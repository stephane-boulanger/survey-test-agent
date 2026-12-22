import { describe, expect, test } from "vitest";
import { runTest } from "../src/tester/bug-test.ts";
import { REQUIREMENT_IDS } from "../src/survey/spec.ts";
import { BUGS, HARMLESS, HOSTILE, SCENARIOS } from "../src/survey/scenarios.ts";
import { REFERENCE } from "./reference.ts";
import { useSurvey } from "./browser.ts";

const survey = useSurvey();

describe("planted bugs", () => {
  test("every planted bug has a reference test and breaks a known requirement", () => {
    expect(Object.keys(REFERENCE).sort()).toEqual([...BUGS, HOSTILE].map((s) => s.id).sort());
    for (const s of [...BUGS, HOSTILE]) expect(s.breaks.length && s.breaks.every((id) => (REQUIREMENT_IDS as string[]).includes(id))).toBeTruthy();
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
  });

  test.for([...BUGS, HOSTILE].map((s) => s.id))("%s: the reference test fails on it and passes on the clean survey", async (id) => {
    const [planted, clean] = await Promise.all([runTest(survey.site(id).open, REFERENCE[id]!), runTest(survey.site("clean").open, REFERENCE[id]!)]);
    expect(planted.outcome, JSON.stringify(planted)).toBe("fails");
    expect(clean.outcome, JSON.stringify(clean)).toBe("passes");
  });
});

describe("harmless copies", () => {
  test.for(HARMLESS.map((s) => s.id))("%s: no reference test fails on it", async (id) => {
    const results = await Promise.all(Object.entries(REFERENCE).map(async ([bug, t]) => [bug, (await runTest(survey.site(id).open, t)).outcome]));
    expect(results.filter(([, outcome]) => outcome !== "passes")).toEqual([]);
  });
});
