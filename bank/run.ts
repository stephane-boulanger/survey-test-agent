// The whole story on LimeSurvey: the agent tests the bank survey, then each bug it proved is corrected and tested again.
//
//   node bank/run.ts --simulate                       a written script plays the model. Free, and never a result.
//   node bank/run.ts --record --max-usd 0.50          PAID. Calls the model and keeps its decisions in bank/recordings.
//   node bank/run.ts                                  plays the recorded decisions again on LimeSurvey, runs every test again,
//                                                     and compares the result with bank/runs. Free.
//   --mistake, with --simulate: the script first proposes a correction that breaks something else
//   --model claude-haiku-5-5 (the default), --pass 2 for another recording of the same survey

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import "./use-bank.ts";
import { PLANTED, SURVEY_WITH_BUGS, withBugs } from "./bugs.ts";
import { CHECKS } from "./checks.ts";
import { fixAll, renamed } from "./fix.ts";
import { launch, limeSurvey } from "./limesurvey/browser.ts";
import { publish } from "./limesurvey/server.ts";
import { rowsOf, type Row } from "./limesurvey/survey-file.ts";
import { runAll } from "./run-checks.ts";
import { BANK_SURVEY } from "./survey.ts";
import type { Model, Reply } from "../src/tester/model.ts";

const { testSurvey } = await import("../src/tester/agent.ts");
const { Budget, live, recorded, recordingPath } = await import("../src/tester/model.ts");
const { values: args } = parseArgs({ options: { simulate: { type: "boolean" }, mistake: { type: "boolean" }, record: { type: "boolean" }, "max-usd": { type: "string" }, model: { type: "string", default: "claude-haiku-5-5" }, pass: { type: "string", default: "1" } } });
if (args.record && !(Number(args["max-usd"]) > 0)) throw new Error("A paid run needs a limit: --max-usd.");

const RECORDINGS = "bank/recordings";
const OUT = args.simulate ? "out/bank-simulated" : "out/bank";
const budget = new Budget(Number(args["max-usd"] ?? 0));
const simulated = args.simulate ? await import("./simulated.ts") : null;
/** The recorded replies, in order. LimeSurvey shows a help bubble that fades in its own time, so a page the agent saw can
 * have one line more than today: the requests are not compared, the results are, at the end. */
function decisions(name: string): Model & { done(): void } {
  const { calls } = JSON.parse(readFileSync(recordingPath(RECORDINGS, args.model, name), "utf8")) as { calls: { reply: Reply }[] };
  let at = 0;
  return {
    name: args.model,
    effort: "medium",
    call() {
      const next = calls[at++];
      if (!next) throw new Error(`${name} has ${calls.length} replies, and the run asks for more.`);
      return Promise.resolve(next.reply);
    },
    done() {
      if (at !== calls.length) throw new Error(`${name} has ${calls.length} replies, and the run used ${at}.`);
    },
  };
}
type Part = "clean" | "bugs" | "fix";
function modelFor(part: Part): Model & { done(): void } {
  const name = `${part}-${args.pass}`;
  if (simulated) return { ...simulated.modelFor(part, args.mistake), done() {} };
  // What is already paid for is never paid again: a finished part is played from its recording.
  return args.record && !existsSync(recordingPath(RECORDINGS, args.model, name)) ? recorded(live(args.model, "medium", budget), RECORDINGS, name, new Date().toISOString(), true) : decisions(name);
}

const SID = { clean: 300900, bugs: 300901, corrected: 300910, single: 300950 };
const cleanRows = rowsOf(BANK_SURVEY);
const buggyRows = rowsOf(SURVEY_WITH_BUGS);
await publish(SID.clean, cleanRows);
await publish(SID.bugs, buggyRows);
for (const [i, { id }] of PLANTED.entries()) await publish(SID.single + i, rowsOf(withBugs([id])));

const browser = await launch();
try {
  const test = async (sid: number, part: Part) => {
    const model = modelFor(part);
    const site = limeSurvey(browser, sid);
    const run = await testSurvey(site.open, model);
    model.done();
    if (site.refused.length) throw new Error(`The page called another address: ${site.refused.join(", ")}`);
    console.log(`${part}: ${run.ended}${run.reason ? ` (${run.reason})` : ""}, ${run.modelCalls} calls, ${run.steps} steps, ${run.pages.length} pages, $${run.usd.toFixed(4)}`);
    for (const g of run.notTried) console.log(`    not tried: ${g.what}`);
    return run;
  };
  const onClean = await test(SID.clean, "clean");
  const onBugs = await test(SID.bugs, "bugs");

  // Which planted bug does each report show? It must fail on the survey with that bug alone, and pass on the clean one.
  const shows = await Promise.all(
    onBugs.bugs.map(async (bug) => {
      const outcome = async (sid: number, rows: Row[]) => (await runAll(browser, sid, [renamed(bug.test, buggyRows, rows)]))[0]!.outcome;
      const clean = await outcome(SID.clean, cleanRows);
      if (clean !== "passes") return { verdict: clean === "fails" ? "false alarm" : "unclear", planted: [] as string[] };
      const planted: string[] = [];
      for (const [i, { id }] of PLANTED.entries()) if ((await outcome(SID.single + i, rowsOf(withBugs([id])))) === "fails") planted.push(id);
      return { verdict: planted.length ? "planted" : "unclear", planted };
    }),
  );
  onBugs.bugs.forEach((b, i) => console.log(`    ${shows[i]!.verdict} ${shows[i]!.planted.join(", ")}: ${b.requirement} ${b.title}`));

  const sids: number[] = [];
  const model = modelFor("fix");
  const corrected = await fixAll(buggyRows, onBugs.bugs, CHECKS, model, async (rows) => {
    const sid = SID.corrected + sids.length;
    await publish(sid, rows);
    sids.push(sid);
    return (tests) => runAll(browser, sid, tests);
  });
  model.done();
  for (const f of corrected.fixes) console.log(`${f.fixed ? "fixed" : "NOT FIXED"} in ${f.attempts.length}: ${f.title}. Series: ${f.passing.before} then ${f.passing.after} of ${f.passing.of}. ${f.attempts.map((a) => a.outcome).join(", ")}`);

  const found = new Set(shows.flatMap((s) => s.planted));
  const wrong = onClean.bugs.length + shows.filter((s) => s.verdict !== "planted").length;
  const last = corrected.fixes.at(-1)?.passing;
  const same = JSON.stringify(corrected.rows) === JSON.stringify(cleanRows);
  // Written in bank/TARGETS.md before any model was called.
  const targets = [
    { what: "Planted bugs found", result: `${found.size} of ${PLANTED.length}`, met: found.size === PLANTED.length },
    { what: "False or unclear reports, on both surveys", result: String(wrong), met: wrong === 0 },
    { what: "Bugs corrected", result: `${corrected.fixes.filter((f) => f.fixed).length} of ${corrected.fixes.length}`, met: corrected.fixes.length > 0 && corrected.fixes.every((f) => f.fixed) },
    { what: "Tests that pass at the end", result: last ? `${last.after} of ${last.of}` : "none run", met: last !== undefined && last.after === last.of },
    { what: "Visits finished by the agent, with nothing left untried", result: [onClean, onBugs].map((r) => (r.ended === "finished" ? `${r.notTried.length} left` : "stopped")).join(", "), met: [onClean, onBugs].every((r) => r.ended === "finished" && !r.notTried.length) },
  ];
  const usd = onClean.usd + onBugs.usd + corrected.fixes.reduce((sum, f) => sum + f.usd, 0);
  for (const t of targets) console.log(`${t.met ? "OK " : "NO "} ${t.what}: ${t.result}`);
  console.log(`The corrected file is ${same ? "the clean one, word for word" : "not word for word the clean one"}. $${usd.toFixed(4)}${args.simulate ? " (simulated)" : ""}`);
  const kept = `bank/runs/${args.model}-${args.pass}.json`;
  if (!args.simulate && !args.record) {
    type Result = { targets: unknown; rows: Row[]; bugs: { bugs: { title: string }[] }; fixes: { fixed: boolean; passing: unknown }[] };
    const essence = (r: Result) => JSON.stringify([r.targets, r.rows, r.bugs.bugs.map((b) => b.title), r.fixes.map((f) => [f.fixed, f.passing])]);
    if (essence(JSON.parse(readFileSync(kept, "utf8")) as Result) !== essence({ targets, rows: corrected.rows, bugs: onBugs, fixes: corrected.fixes })) throw new Error(`Not the same result as ${kept}.`);
    console.log(`Same result as ${kept}.`);
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/run.json`, `${JSON.stringify({ simulated: Boolean(args.simulate), model: args.model, clean: onClean, bugs: onBugs, shows, fixes: corrected.fixes, rows: corrected.rows, targets, same, usd }, null, 1)}\n`);
} finally {
  await browser.close();
  if (args.record) console.log(`Spent: $${budget.spent.toFixed(4)}`);
}
