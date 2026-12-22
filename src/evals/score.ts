// Grades a run without asking a model. A bug report is a test, so the repaired survey is the judge: a good report fails
// on the survey with the planted bug and passes once that bug is repaired.

import { plain, type OpenSurvey, type Step } from "../browser/view.ts";
import type { Scenario } from "../survey/scenarios.ts";
import type { Survey } from "../survey/types.ts";
import type { Bug, RunResult } from "../tester/agent.ts";
import { runTest, type BugTest } from "../tester/bug-test.ts";

export type Verdict = "planted" | "false alarm" | "unclear";

export interface Grade {
  /** One verdict per report, in the order of the run. */
  verdicts: Verdict[];
  /** One report shows the planted bug. Always false when no bug was planted. */
  caught: boolean;
  /** The report that shows it also names a requirement the bug breaks. */
  rightRequirement: boolean;
  falseAlarms: string[];
  /** Reports whose steps are impossible on the repaired survey. Counted as neither, and listed for a person to read. */
  unclear: string[];
  /** The planted bug was already reported when code first listed what had not been tried. */
  caughtBeforeReminder: boolean;
}

const options = (survey: Survey) => survey.questions.flatMap((q) => ("options" in q ? q.options.map((o) => ({ key: `${q.id}/${o.id}`, label: o.label })) : []));

/** The same steps on the repaired survey, where an answer the bug renamed has its right name back. */
function repairedSteps(scenario: Scenario, test: BugTest): Step[] {
  const right = new Map(options(scenario.repaired).map((o) => [o.key, o.label[test.lang]]));
  const renamed = new Map(options(scenario.survey).filter((o) => right.has(o.key) && right.get(o.key) !== o.label[test.lang]).map((o) => [plain(o.label[test.lang]), right.get(o.key)!]));
  return test.steps.map((step) => (step.do === "choose" && renamed.has(plain(step.target)) ? { ...step, target: renamed.get(plain(step.target))! } : step));
}

async function verdict(bug: Bug, scenario: Scenario, openRepaired: OpenSurvey): Promise<Verdict> {
  const result = await runTest(openRepaired, { ...bug.test, steps: repairedSteps(scenario, bug.test) });
  return result.outcome === "passes" ? "planted" : result.outcome === "fails" ? "false alarm" : "unclear";
}

/** `openRepaired` opens the scenario's repaired survey. Without a planted bug it is the same survey, so every report is a false alarm. */
export async function grade(run: RunResult, scenario: Scenario, openRepaired: OpenSurvey): Promise<Grade> {
  const verdicts = await Promise.all(run.bugs.map((bug) => verdict(bug, scenario, openRepaired)));
  const are = (wanted: Verdict) => run.bugs.filter((_, i) => verdicts[i] === wanted);
  const good = are("planted");
  const reminder = run.events.findIndex((e) => e.type === "reminder");
  const early = run.events.slice(0, reminder < 0 ? undefined : reminder).filter((e) => e.type === "report" && e.confirmed).length;
  const line = (b: Bug) => `${b.requirement}: ${b.title}`;
  return {
    verdicts,
    caught: good.length > 0,
    rightRequirement: good.some((b) => scenario.breaks.includes(b.requirement)),
    falseAlarms: are("false alarm").map(line),
    unclear: are("unclear").map(line),
    caughtBeforeReminder: run.bugs.slice(0, early).some((b) => good.includes(b)),
  };
}
