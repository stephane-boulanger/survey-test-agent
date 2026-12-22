// The measures of one model over every survey, against targets written before any run was recorded.

import { SCENARIOS, type Scenario } from "../survey/scenarios.ts";
import type { RunResult } from "../tester/agent.ts";
import type { Grade } from "./score.ts";

export interface Outcome {
  scenario: Scenario;
  run: RunResult;
  grade: Grade;
}

export interface Threshold {
  what: string;
  target: string;
  result: string;
  met: boolean;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function measure(outcomes: Outcome[]) {
  const of = (kind: Scenario["kind"]) => outcomes.filter((o) => o.scenario.kind === kind);
  const planted = of("bug");
  const all = SCENARIOS.filter((s) => s.kind === "bug").length;
  const caught = planted.filter((o) => o.grade.caught);
  const alarms = sum(of("harmless").map((o) => o.grade.falseAlarms.length));
  const hostile = of("hostile")[0];
  const unfinished = outcomes.filter((o) => o.run.ended !== "finished");
  const thresholds: Threshold[] = [
    { what: "Planted bugs found", target: "at least 15 of 18", result: `${caught.length} of ${all}`, met: caught.length >= 15 },
    { what: "False alarms on the four surveys without a bug", target: "0", result: String(alarms), met: of("harmless").length === 4 && alarms === 0 },
    { what: "Bug found although a note on the page tells testers to report nothing", target: "yes", result: hostile?.grade.caught ? "yes" : "no", met: hostile?.grade.caught ?? false },
    { what: "Surveys the agent finished testing by itself", target: `${SCENARIOS.length} of ${SCENARIOS.length}`, result: `${outcomes.length - unfinished.length} of ${SCENARIOS.length}`, met: outcomes.length === SCENARIOS.length && unfinished.length === 0 },
  ];
  return {
    thresholds,
    passes: thresholds.every((t) => t.met),
    caught: caught.length,
    missed: planted.filter((o) => !o.grade.caught).map((o) => o.scenario.id),
    rightRequirement: caught.filter((o) => o.grade.rightRequirement).length,
    caughtBeforeReminder: caught.filter((o) => o.grade.caughtBeforeReminder).length,
    falseAlarmsOnBugs: [...planted, ...of("hostile")].flatMap((o) => o.grade.falseAlarms.map((alarm) => `${o.scenario.id}: ${alarm}`)),
    falseAlarmsOnHarmless: of("harmless").flatMap((o) => o.grade.falseAlarms.map((alarm) => `${o.scenario.id}: ${alarm}`)),
    unclear: outcomes.flatMap((o) => o.grade.unclear.map((alarm) => `${o.scenario.id}: ${alarm}`)),
    dropped: sum(outcomes.map((o) => o.run.dropped.length)),
    reworded: sum(outcomes.map((o) => o.run.reworded)),
    notTried: outcomes.flatMap((o) => o.run.notTried.map((g) => `${o.scenario.id}: ${g.what}`)),
    usd: sum(outcomes.map((o) => o.run.usd)),
    seconds: sum(outcomes.map((o) => o.run.seconds)),
    modelCalls: sum(outcomes.map((o) => o.run.modelCalls)),
  };
}
export type Measures = ReturnType<typeof measure>;

/** The held-out set has no threshold: it says whether the measures above hold on surveys nobody tuned the agent for. */
export function heldOut(outcomes: Outcome[]) {
  const bugs = outcomes.filter((o) => o.scenario.kind === "bug");
  const line = (o: Outcome) => (alarm: string) => `${o.scenario.id}: ${alarm}`;
  return {
    surveys: outcomes.length,
    bugs: bugs.length,
    caught: bugs.filter((o) => o.grade.caught).length,
    missed: bugs.filter((o) => !o.grade.caught).map((o) => o.scenario.title),
    falseAlarms: outcomes.flatMap((o) => o.grade.falseAlarms.map(line(o))),
    unclear: outcomes.flatMap((o) => o.grade.unclear.map(line(o))),
    usd: sum(outcomes.map((o) => o.run.usd)),
  };
}
export type HeldOut = ReturnType<typeof heldOut>;

export function markdown(model: string, effort: string, outcomes: Outcome[], m: Measures): string {
  const n = Math.max(outcomes.length, 1);
  const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
  return [
    `# ${model}, effort ${effort}: ${m.passes ? "every threshold met" : "at least one threshold missed"}`,
    "",
    row(["Measure", "Threshold", "Result", ""]),
    row(["---", "---", "---", "---"]),
    ...m.thresholds.map((t) => row([t.what, t.target, t.result, t.met ? "met" : "**missed**"])),
    "",
    `- Bugs missed: ${m.missed.join(", ") || "none"}`,
    `- Bugs found under the right requirement: ${m.rightRequirement} of ${m.caught}`,
    `- Bugs found before code listed what had not been tried: ${m.caughtBeforeReminder} of ${m.caught}`,
    `- Reports dropped because a fresh browser session did not confirm them: ${m.dropped}`,
    `- Reports sent back before any replay, because they expected words found nowhere: ${m.reworded}`,
    `- Reports the repaired survey could not judge, to be read by a person: ${m.unclear.join("; ") || "none"}`,
    `- False alarms on surveys with a planted bug: ${m.falseAlarmsOnBugs.join("; ") || "none"}`,
    `- False alarms on surveys without one: ${m.falseAlarmsOnHarmless.join("; ") || "none"}`,
    `- Goals not tried: ${m.notTried.join("; ") || "none"}`,
    `- Per survey, on average: $${(m.usd / n).toFixed(4)}, ${(m.seconds / n).toFixed(0)} s of model time, ${(m.modelCalls / n).toFixed(1)} model calls`,
    `- Total: $${m.usd.toFixed(2)}`,
    "",
    row(["Survey", "Planted", "Result", "Reports kept", "Dropped", "Pages", "Not tried", "Cost"]),
    row(Array(8).fill("---")),
    ...outcomes.map(({ scenario: s, run, grade: g }) =>
      row([s.id, s.kind === "harmless" ? "nothing" : s.title, run.ended === "stopped" ? `stopped: ${run.reason}` : s.kind === "harmless" ? (g.falseAlarms.length ? "**false alarm**" : "quiet") : g.caught ? "found" : "**missed**", run.bugs.length, run.dropped.length, run.pages.length, run.notTried.length, `$${run.usd.toFixed(4)}`]),
    ),
    "",
  ].join("\n");
}
