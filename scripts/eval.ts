// Runs the agent on every survey and measures it.
//
//   node scripts/eval.ts                                      replays the recordings: no key, no network, no cost
//   node scripts/eval.ts --record --max-usd 2                 records with the real model (needs `ant auth login` or ANTHROPIC_API_KEY).
//                                                             The limit covers the whole command. Claude Sonnet 5.6 needs more than 2,
//                                                             and keeps the price of a fallback aside for each call.
//   Options: --model claude-haiku-5-5   --effort low|medium|high   --only id,id   --missing (record what has no recording)
//            --resume (go on with runs cut by the limit, without paying again for their calls; add --missing, or the surveys
//            already finished are recorded and paid again)   --at-once 8 (surveys in parallel)
//            --pass 2 (another set of recordings, in recordings/pass-2, to see whether the results hold)
//            --strict (exit 1 when a threshold is missed)   --held-out (the 8 surveys kept aside instead of the 23)

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { bundleSurvey } from "../src/browser/bundle.ts";
import { surveySite } from "../src/browser/playwright.ts";
import { heldOut, markdown, measure, type Outcome } from "../src/evals/report.ts";
import { grade } from "../src/evals/score.ts";
import { HELD_OUT } from "../src/survey/held-out.ts";
import { SCENARIOS, type Scenario } from "../src/survey/scenarios.ts";
import { testSurvey } from "../src/tester/agent.ts";
import { Budget, live, recorded, recordingPath, replayed, type Effort } from "../src/tester/model.ts";

const { values: args } = parseArgs({
  options: {
    model: { type: "string", default: "claude-haiku-5-5" },
    effort: { type: "string", default: "medium" },
    record: { type: "boolean", default: false },
    missing: { type: "boolean", default: false },
    resume: { type: "boolean", default: false },
    "at-once": { type: "string", default: "8" },
    only: { type: "string" },
    pass: { type: "string", default: "1" },
    "max-usd": { type: "string" },
    strict: { type: "boolean", default: false },
    "held-out": { type: "boolean", default: false },
  },
});
if (!/^[1-9]$/.test(args.pass)) throw new Error("--pass needs a number, from 1 to 9.");
// The name is part of the path of the recordings.
if (!/^[a-z0-9-]+$/.test(args.model)) throw new Error(`Unknown model ${args.model}`);
/** The first pass is the published one: the others never touch its files. */
const suffix = args.pass === "1" ? "" : `-pass-${args.pass}`;
const DIR = args.pass === "1" ? "recordings" : `recordings/pass-${args.pass}`;
const effort = args.effort as Effort;
if (!["low", "medium", "high"].includes(effort)) throw new Error(`Unknown effort ${effort}`);
if (args.record && !(Number(args["max-usd"]) > 0)) throw new Error("A recorded run costs money: give its limit with --max-usd.");

const only = args.only?.split(",");
const scenarios = (args["held-out"] ? HELD_OUT : SCENARIOS).filter((s) => !only || only.includes(s.id));
if (!scenarios.length) throw new Error(`No survey is named ${args.only}.`);
const atOnce = Number(args["at-once"]);
if (!(atOnce >= 1)) throw new Error("--at-once needs a number, from 1.");
const budget = new Budget(Number(args["max-usd"] ?? 0));
const now = new Date().toISOString();
const [browser, html] = await Promise.all([chromium.launch(), bundleSurvey()]);
const outcomes = new Map<string, Outcome>();
let effortUsed: Effort = effort;
const failures: string[] = [];

async function runOne(scenario: Scenario) {
  const isLive = args.record && !(args.missing && existsSync(recordingPath(DIR, args.model, scenario.id)));
  const model = isLive ? recorded(live(args.model, effort, budget), DIR, scenario.id, now, args.resume) : replayed(DIR, args.model, scenario.id);
  effortUsed = model.effort;
  const site = surveySite(browser, html, scenario.id);
  const run = await testSurvey(site.open, model);
  model.done();
  if (site.refused.length) throw new Error(`The page called another address: ${site.refused.join(", ")}`);
  const result = await grade(run, scenario, surveySite(browser, html, scenario.id, true).open);
  outcomes.set(scenario.id, { scenario, run, grade: result });
  const verdict = scenario.kind === "harmless" ? (result.falseAlarms.length ? "FALSE ALARM" : "quiet") : result.caught ? "found" : "MISSED";
  console.log(`${verdict.padEnd(12)}${scenario.id.padEnd(22)}${run.ended}, ${run.bugs.length} kept, ${run.dropped.length} dropped, ${run.pages.length} pages, ${run.modelCalls} calls, ${run.notTried.length} not tried, $${run.usd.toFixed(4)}`);
}

const queue = [...scenarios];
await Promise.all(
  Array.from({ length: atOnce }, async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      try {
        await runOne(s);
      } catch (error) {
        failures.push(`${s.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }),
);
await browser.close();

const inOrder = scenarios.flatMap((s) => outcomes.get(s.id) ?? []);
if (inOrder.length && args["held-out"]) {
  const measures = heldOut(inOrder);
  mkdirSync("out", { recursive: true });
  writeFileSync(`out/held-out-${args.model}${suffix}.json`, JSON.stringify({ model: args.model, effort: effortUsed, measures, outcomes: inOrder }, null, 1));
  console.log(`\nHeld-out set, ${args.model}: ${measures.caught} of ${measures.bugs} bugs found, ${measures.falseAlarms.length} false alarms, $${measures.usd.toFixed(2)}`);
  for (const text of [...measures.missed.map((m) => `Missed: ${m}`), ...measures.falseAlarms.map((a) => `False alarm: ${a}`), ...measures.unclear.map((a) => `To be read: ${a}`)]) console.log(`- ${text}`);
} else if (inOrder.length) {
  const measures = measure(inOrder);
  const text = markdown(args.model, effortUsed, inOrder, measures);
  mkdirSync("out", { recursive: true });
  writeFileSync(`out/eval-${args.model}${suffix}.md`, text);
  writeFileSync(`out/eval-${args.model}${suffix}.json`, JSON.stringify({ model: args.model, effort: effortUsed, measures, outcomes: inOrder }, null, 1));
  console.log(`\n${text.split("\n").slice(0, 18).join("\n")}`);
  if (args.strict && (!measures.passes || failures.length)) process.exitCode = 1;
}
if (failures.length) {
  console.error(`\nNot run:\n${failures.map((f) => `- ${f}`).join("\n")}`);
  process.exitCode = 1;
}
