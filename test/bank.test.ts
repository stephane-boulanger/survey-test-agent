// The correction step, without LimeSurvey and without a model: what it accepts, what it sends back, what it undoes.

import { execFileSync } from "node:child_process";
import { describe, expect, test } from "vitest";
import { PLANTED, SURVEY_WITH_BUGS, withBugs } from "../bank/bugs.ts";
import { CHECKS, type Check } from "../bank/checks.ts";
import { apply, ATTEMPTS, fixAll, listing, ProposalError, renamed, type Change, type Trial } from "../bank/fix.ts";
import { rowsOf, type Row } from "../bank/limesurvey/survey-file.ts";
import { modelFor, REPORTS } from "../bank/simulated.ts";
import { REQUIREMENT_IDS } from "../bank/spec.ts";
import { BANK_SURVEY } from "../bank/survey.ts";
import type { Bug } from "../src/tester/agent.ts";
import type { BugTest, TestResult } from "../src/tester/bug-test.ts";
import { lastResults, scripted } from "./fake-model.ts";

const clean = rowsOf(BANK_SURVEY);
const buggy = rowsOf(SURVEY_WITH_BUGS);
const rowOf = (rows: Row[], name: string, language = "en") => rows.findIndex((r) => r.class === "Q" && r.name === name && r.language === language) + 1;
const setApp = (to: string, from = "N"): Change => ({ do: "set", row: rowOf(buggy, "app"), column: "mandatory", from, to });

/** LimeSurvey's part, played by a few rules on the file: enough to say which tests pass. */
const bugs: Bug[] = REPORTS.map((r) => ({ ...r, page: 1, used: [], found: "Found.", early: true }));
const cell = (rows: Row[], name: string, column: keyof Row, language = "en") => rows[rowOf(rows, name, language) - 1]![column]!;
const SERIES: (Check & { holds: (rows: Row[]) => boolean })[] = [
  { ...CHECKS[0]!, title: "six", holds: (rows) => cell(rows, "improve", "relevance").includes('"6"') },
  { ...CHECKS[1]!, title: "email", holds: (rows) => cell(rows, "email", "mandatory") === "Y" },
];
const HOLDS = [
  (rows: Row[]) => !cell(rows, "improve", "relevance").includes('"7"'),
  (rows: Row[]) => cell(rows, "app", "mandatory") === "Y",
  (rows: Row[]) => rows[rowOf(rows, "service")]!.name === "1",
  (rows: Row[]) => !cell(rows, "contact", "text", "fr").includes("offres"),
];
const key = (t: BugTest) => JSON.stringify(t.expectation);
const trial: Trial = (rows) =>
  Promise.resolve((tests) =>
    Promise.resolve(
      tests.map((t): TestResult => {
        const own = bugs.findIndex((b) => key(b.test) === key(t));
        const holds = own >= 0 ? HOLDS[own]! : SERIES.find((s) => key(s.test) === key(t))!.holds;
        return { outcome: holds(rows) ? "passes" : "fails", found: "Seen.", page: { lines: [] }, used: [] };
      }),
    ),
  );
const proposes = (...changes: Change[]) => [{ name: "propose_fix", input: { explanation: "Because.", changes } }];

describe("the bank survey", () => {
  test("each planted bug changes the file and breaks a rule that exists", () => {
    for (const { id, breaks } of PLANTED) {
      expect(rowsOf(withBugs([id]))).not.toEqual(clean);
      for (const rule of breaks) expect(REQUIREMENT_IDS).toContain(rule);
    }
  });

  test("the agent gets the bank's rules, and nothing about trains", () => {
    const script = `await import("./bank/use-bank.ts"); const { SYSTEM_PROMPT, firstMessage } = await import("./src/tester/prompt.ts"); const { TOOLS } = await import("./src/tester/tools.ts"); await import("./src/tester/agent.ts"); console.log(SYSTEM_PROMPT + firstMessage() + JSON.stringify(TOOLS));`;
    const seen = execFileSync("node", ["--input-type=module", "-e", script], { encoding: "utf8" });
    expect(seen).toContain("Norvane Bank");
    expect(seen).not.toMatch(/train|passenger|route|velane/i);
  });
});

describe("a correction", () => {
  test("a setting of the question changes in both languages, a text in one", () => {
    const out = apply(buggy, [setApp("Y")]);
    expect([cell(out, "app", "mandatory"), cell(out, "app", "mandatory", "fr")]).toEqual(["Y", "Y"]);
    expect(cell(buggy, "app", "mandatory")).toBe("N");
    const text = apply(buggy, [{ do: "set", row: rowOf(buggy, "contact", "fr"), column: "text", from: cell(buggy, "contact", "text", "fr"), to: "Autre" }]);
    expect(cell(text, "contact", "text")).toBe(cell(buggy, "contact", "text"));
  });

  test("answers are put in order, or added, in both languages", () => {
    const names = ["1", "2", "3", "4", "5"];
    const ordered = apply(buggy, [{ do: "order_answers", question: "service", names }]);
    for (const language of ["en", "fr"]) expect(ordered.slice(rowOf(ordered, "service", language)).slice(0, 5).map((r) => r.name)).toEqual(names);
    const added = apply(buggy, [{ do: "add_answer", question: "channel", name: "shop", text_en: "In a branch", text_fr: "En agence", before: "email" }]);
    expect(added.slice(rowOf(added, "channel", "fr")).slice(0, 4).map((r) => r.text)).toEqual(["Par chat", "Par téléphone", "En agence", "Par e-mail"]);
  });

  test.for<[string, Change[]]>([
    ["no change", []],
    ["a cell that holds something else", [setApp("Y", "X")]],
    ["a cell set to what it already holds", [setApp("N")]],
    ["a row that is a setting", [{ do: "set", row: 1, column: "text", from: "en", to: "fr" }]],
    ["a row that does not exist", [{ do: "set", row: 9999, column: "text", from: "", to: "x" }]],
    ["an order that forgets an answer", [{ do: "order_answers", question: "service", names: ["1", "2"] }]],
    ["an order that repeats an answer", [{ do: "order_answers", question: "service", names: ["1", "1", "2", "3", "4"] }]],
    ["a question that does not exist", [{ do: "order_answers", question: "nothing", names: [] }]],
    ["an answer whose name is taken", [{ do: "add_answer", question: "service", name: "1", text_en: "a", text_fr: "b", before: null }]],
  ])("refuses %s", ([, changes]) => {
    expect(() => apply(buggy, changes)).toThrow(ProposalError);
  });

  test("a test follows an answer that was renamed", () => {
    const at = buggy.findIndex((r) => r.class === "A" && r.text === "By chat");
    const next = apply(buggy, [{ do: "set", row: at + 1, column: "text", from: "By chat", to: "By live chat" }]);
    const t: BugTest = { lang: "en", steps: [{ do: "choose", target: "By chat" }, { do: "choose", target: "Yes" }], expectation: { page_should: "show", text: "x" } };
    expect(renamed(t, buggy, next).steps).toEqual([{ do: "choose", target: "By live chat" }, { do: "choose", target: "Yes" }]);
  });

  test("the model never sees the settings of the survey", () => {
    expect(listing(buggy)).not.toMatch(/additional_languages|allowprev/);
    expect(listing(buggy)).toContain("Norvane Bank");
  });
});

describe("the loop", () => {
  test("corrects every bug, one after the other, and ends with the clean file", async () => {
    const { rows, fixes } = await fixAll(buggy, bugs, SERIES, modelFor("fix"), trial);
    expect(fixes.map((f) => [f.fixed, f.attempts.length])).toEqual(bugs.map(() => [true, 1]));
    expect(rows).toEqual(clean);
  });

  test("sends back a correction that breaks something else, and starts again from the same file", async () => {
    const { rows, fixes } = await fixAll(buggy, bugs, SERIES, modelFor("fix", true), trial);
    expect(fixes[0]!.attempts.map((a) => a.outcome)).toEqual(["broke something", "fixed"]);
    expect(fixes[0]!.attempts[0]!.broken[0]).toContain("six");
    expect(rows).toEqual(clean);
  });

  test("gives up after a few proposals and leaves the file as it was", async () => {
    const model = scripted([proposes(setApp("Y", "X")), proposes({ do: "set", row: rowOf(buggy, "email"), column: "maximum_chars", from: "120", to: "100" }), "I am not sure.", proposes(setApp("Y"))]);
    const { rows, fixes } = await fixAll(buggy, [bugs[1]!], SERIES, model, trial);
    expect(model.seen).toHaveLength(ATTEMPTS);
    expect(fixes[0]!.attempts.map((a) => a.outcome)).toEqual(["not applied", "test still fails", "not applied"]);
    expect(lastResults(model.seen[1]!)).toContain("does not hold");
    expect(rows).toEqual(buggy);
  });

  test("a bug that comes back stops a later correction", async () => {
    const undo = proposes({ do: "set", row: rowOf(buggy, "app"), column: "mandatory", from: "Y", to: "N" }, { do: "order_answers", question: "service", names: ["1", "2", "3", "4", "5"] });
    const good = proposes({ do: "order_answers", question: "service", names: ["1", "2", "3", "4", "5"] });
    const { fixes } = await fixAll(buggy, [bugs[1]!, bugs[2]!], SERIES, scripted([proposes(setApp("Y")), undo, good]), trial);
    expect(fixes[1]!.attempts.map((a) => a.outcome)).toEqual(["broke something", "fixed"]);
    expect(fixes[1]!.attempts[0]!.broken[0]).toContain("An earlier bug is back");
  });
});
