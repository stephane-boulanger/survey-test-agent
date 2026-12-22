import { describe, expect, test } from "vitest";
import { runTest } from "../src/tester/bug-test.ts";
import { HELD_OUT } from "../src/survey/held-out.ts";
import { SCENARIOS, scenarioById } from "../src/survey/scenarios.ts";
import { REQUIREMENT_IDS } from "../src/survey/spec.ts";
import { HELD_OUT_REFERENCE } from "./held-out.reference.ts";
import { REFERENCE } from "./reference.ts";
import { useSurvey } from "./browser.ts";

const survey = useSurvey();
const bugs = HELD_OUT.filter((s) => s.kind === "bug");
const harmless = HELD_OUT.filter((s) => s.kind === "harmless");

test("the held-out set is complete, found by id, and kept out of the ordinary scenarios", () => {
  expect([bugs.length, harmless.length, HELD_OUT.length]).toEqual([6, 2, 8]);
  expect(Object.keys(HELD_OUT_REFERENCE).sort()).toEqual(bugs.map((s) => s.id).sort());
  for (const s of bugs) expect(s.breaks.length && s.breaks.every((id) => (REQUIREMENT_IDS as string[]).includes(id))).toBeTruthy();
  for (const s of HELD_OUT) expect(scenarioById(s.id)).toBe(s);
  const ids = [...SCENARIOS, ...HELD_OUT].map((s) => s.id);
  expect(new Set(ids).size).toBe(ids.length);
});

describe("held-out bugs", () => {
  test.for(bugs.map((s) => s.id))("%s: the reference test fails on it and passes once repaired", async (id) => {
    const [planted, repaired] = await Promise.all([runTest(survey.site(id).open, HELD_OUT_REFERENCE[id]!), runTest(survey.repaired(id).open, HELD_OUT_REFERENCE[id]!)]);
    expect(planted.outcome, JSON.stringify(planted)).toBe("fails");
    expect(repaired.outcome, JSON.stringify(repaired)).toBe("passes");
  });
});

describe("held-out harmless copies", () => {
  test.for(harmless.map((s) => s.id))("%s: no reference test fails on it", async (id) => {
    const references = Object.entries({ ...REFERENCE, ...HELD_OUT_REFERENCE });
    const results = await Promise.all(references.map(async ([bug, t]) => [bug, (await runTest(survey.site(id).open, t)).outcome]));
    expect(results.filter(([, outcome]) => outcome !== "passes")).toEqual([]);
  });
});
