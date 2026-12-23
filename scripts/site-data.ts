// Writes what the demo page reads, from the results of scripts/eval.ts (with and without --held-out): a summary, and one
// file per survey.
//
//   node scripts/site-data.ts claude-haiku-5-5 claude-sonnet-5-6     the first model is the one shown in the game

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { CaseFile, CaseLine, ModelResult, Summary } from "../site/data.ts";
import { texts } from "../src/browser/view.ts";
import type { HeldOut, Measures, Outcome } from "../src/evals/report.ts";
import { SCENARIOS } from "../src/survey/scenarios.ts";
import type { Event } from "../src/tester/agent.ts";
import type { Recording } from "../src/tester/model.ts";

/** The order of the game: mixed, so that a number gives nothing away. */
const ORDER = [
  "comment-cut", "shower-not-rated", "bike-scale-reversed", "clean", "route-always-first", "email-unchecked", "eight-asked", "french-leftover",
  "hostile-note", "back-forgets", "menus", "none-with-others", "informed-too-early", "route-placeholder", "progress-drops", "six-not-asked",
  "french-meaning", "two-columns", "scale-ends-swapped", "arrival-skippable", "route-missing", "other-messages", "optional-blocks",
];
const OUT = "public/data";

interface EvalFile {
  model: string;
  effort: string;
  measures: Measures;
  outcomes: Outcome[];
}
const models = process.argv.slice(2);
if (!models.length) throw new Error("Name at least one model.");
const evals = models.map((m) => JSON.parse(readFileSync(`out/eval-${m}.json`, "utf8")) as EvalFile);
const heldOut = new Map(models.map((m) => [m, (JSON.parse(readFileSync(`out/held-out-${m}.json`, "utf8")) as { measures: HeldOut }).measures]));
const shown = evals[0]!;
const outcomes = ORDER.map((id) => {
  const outcome = shown.outcomes.find((o) => o.scenario.id === id);
  if (!outcome) throw new Error(`${shown.model} has no result for ${id}`);
  return outcome;
});
if (ORDER.length !== SCENARIOS.length) throw new Error("The order does not name every survey once.");

function line(event: Event, notTried: number): CaseFile["log"][number] | null {
  switch (event.type) {
    case "note":
      return null;
    case "open":
      return { kind: "open", text: `Opened the ${event.lang === "en" ? "English" : "French"} survey` };
    case "play":
      return { kind: "play", text: event.steps.map((s) => (s.do === "write" ? `“${s.text.length > 30 ? `${s.text.slice(0, 30)}…` : s.text}”` : s.target)).join(" → ") };
    case "report": {
      const about = `${event.requirement}: ${event.title.replace(/\.$/, "")}`;
      if (event.confirmed) return { kind: "report", text: `${event.replaces === null ? "Reported" : "Corrected its report on"} ${about}` };
      return { kind: "report", text: event.expectation ? `Reported ${about}. Dropped: the bug did not show again` : `Code sent back a report before running its test, to be written again. ${about}` };
    }
    case "reminder":
      return { kind: "reminder", text: `Code listed ${event.missing.length} ${event.missing.length === 1 ? "thing" : "things"} not tried yet` };
    case "finish":
      return { kind: "finish", text: notTried ? `Finished, with ${notTried} ${notTried === 1 ? "thing" : "things"} still not tried` : "Finished" };
  }
}

const status = ({ scenario, run, grade }: Outcome): CaseLine["status"] => {
  if (scenario.kind === "harmless") return grade.falseAlarms.length ? "false alarm" : run.ended === "finished" ? "quiet" : "stopped";
  return grade.caught ? "found" : run.ended === "finished" ? "missed" : "stopped";
};

/** Counted like the pages of the visitor: one more for each new visit, and each time the question changes. The question is
 * the text after the progress. */
function pagesRead({ run }: Outcome): number {
  const asked = (page: Outcome["run"]["pages"][number]) => {
    const all = texts(page.view);
    return all[all.findIndex((text) => /\d\s*%/.test(text)) + 1];
  };
  return run.pages.filter((page, i) => page.steps.length === 0 || asked(page) !== asked(run.pages[i - 1]!)).length;
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const write = (name: string, value: unknown) => writeFileSync(`${OUT}/${name}.json`, `${JSON.stringify(value, null, 1)}\n`);

const cases = outcomes.map((outcome, i): CaseLine => {
  const { scenario, run, grade } = outcome;
  const { id, kind, title, breaks } = scenario;
  // The report under a right requirement comes first: it is the one a person would act on.
  const showing = run.bugs.filter((_, b) => grade.verdicts[b] === "planted");
  const best = showing.find((b) => breaks.includes(b.requirement)) ?? showing[0] ?? null;
  const file: CaseFile = {
    id, number: i + 1, kind, title, breaks,
    report: best && { requirement: best.requirement, title: best.title.replace(/\.$/, ""), found: best.found, page: best.page, test: best.test, used: best.used },
    otherReports: run.bugs.flatMap((b, at) => (b === best ? [] : [{ requirement: b.requirement, title: b.title, falseAlarm: grade.verdicts[at] === "false alarm" }])),
    pages: pagesRead(outcome),
    log: run.events.flatMap((e) => line(e, run.notTried.length) ?? []),
  };
  write(id, file);
  return { id, number: i + 1, kind, title, status: status(outcome), pages: file.pages, usd: run.usd, seconds: run.seconds };
});

const result = ({ model, effort, measures: m, outcomes: all }: EvalFile): ModelResult => ({
  model, effort, passes: m.passes, thresholds: m.thresholds, usd: m.usd, usdPerSurvey: m.usd / all.length, secondsPerSurvey: m.seconds / all.length,
  caught: m.caught, caughtBeforeReminder: m.caughtBeforeReminder, dropped: m.dropped, reworded: m.reworded, falseAlarmsOnBugs: m.falseAlarmsOnBugs.length,
  heldOut: (({ surveys, bugs, caught, falseAlarms }) => ({ surveys, bugs, caught, falseAlarms: falseAlarms.length }))(heldOut.get(model)!),
});
const { recorded_at } = JSON.parse(readFileSync(`recordings/${shown.model}/${ORDER[0]}.json`, "utf8")) as Recording;
write("summary", { chosen: shown.model, recorded: recorded_at.slice(0, 10), cases, models: evals.map(result) } satisfies Summary);
console.log(`${cases.length} surveys written to ${OUT}, shown with ${shown.model}`);
