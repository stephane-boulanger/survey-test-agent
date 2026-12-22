// Grades a run without asking a model. A bug report is a test, so the clean survey is the judge: a good report fails on
// the survey with the planted bug and passes on the clean one.

import type { OpenSurvey } from "../browser/view.ts";
import type { Scenario } from "../survey/scenarios.ts";
import type { Bug, RunResult } from "../tester/agent.ts";
import { runTest } from "../tester/bug-test.ts";

export interface Grade {
  /** One report shows the planted bug. Always false when no bug was planted. */
  caught: boolean;
  /** The report that shows it also names a requirement the bug breaks. */
  rightRequirement: boolean;
  falseAlarms: string[];
  /** The planted bug was already reported when code first listed what had not been tried. */
  caughtBeforeReminder: boolean;
}

/** True when the report is about the planted bug, false when it is a false alarm. */
async function isPlanted(bug: Bug, scenario: Scenario, openClean: OpenSurvey): Promise<boolean> {
  if (scenario.kind === "harmless") return false;
  const onClean = await runTest(openClean, bug.test);
  // The bug itself can make a step impossible on the clean survey (an answer left in English, for example).
  // The requirement then decides.
  return onClean.outcome === "passes" || (onClean.outcome === "cannot_run" && scenario.breaks.includes(bug.requirement));
}

export async function grade(run: RunResult, scenario: Scenario, openClean: OpenSurvey): Promise<Grade> {
  const planted = await Promise.all(run.bugs.map((bug) => isPlanted(bug, scenario, openClean)));
  const good = run.bugs.filter((_, i) => planted[i]);
  const reminder = run.events.findIndex((e) => e.type === "reminder");
  const early = run.events.slice(0, reminder < 0 ? undefined : reminder).filter((e) => e.type === "report" && e.confirmed).length;
  return {
    caught: good.length > 0,
    rightRequirement: good.some((b) => scenario.breaks.includes(b.requirement)),
    falseAlarms: run.bugs.filter((_, i) => !planted[i]).map((b) => `${b.requirement}: ${b.title}`),
    caughtBeforeReminder: run.bugs.slice(0, early).some((b) => good.includes(b)),
  };
}
