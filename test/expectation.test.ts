import { expect, test } from "vitest";
import { describe as pageAsText, plain, progress, type View } from "../src/browser/view.ts";
import { check } from "../src/tester/expectation.ts";

const view: View = {
  lines: [
    { kind: "text", text: "Dove 38 % completed" },
    { kind: "text", text: "L’équipage du train" },
    { kind: "text", text: "10 = Not at all likely" },
    { kind: "control", role: "radio", name: "Dissatisfied", selected: true },
    { kind: "control", role: "radio", name: "Very satisfied", selected: false },
    { kind: "control", role: "field", name: "Comment", value: "hello" },
    { kind: "control", role: "button", name: "Next" },
  ],
};
const met = (expectation: Parameters<typeof check>[0]) => check(expectation, view).met;

test("a text is found whole, whatever its apostrophes, spaces and capitals", () => {
  expect(met({ page_should: "show", text: "l'équipage  DU train" })).toBe(true);
  expect(met({ page_should: "show", text: "0 = Not at all likely" })).toBe(false);
  expect(met({ page_should: "show", text: "satisfied" })).toBe(true);
  expect(met({ page_should: "not_show", text: "atisfied" })).toBe(true);
  expect(met({ page_should: "show", text: "next" })).toBe(true);
  expect(met({ page_should: "show", text: "" })).toBe(false);
  expect(met({ page_should: "show", text: "likely (10)" })).toBe(false);
});

test("answers, selection, text and progress are compared in full", () => {
  expect(met({ page_should: "offer", answers: ["Dissatisfied", "Very satisfied"] })).toBe(true);
  expect(met({ page_should: "offer", answers: ["Very satisfied", "Dissatisfied"] })).toBe(false);
  expect(met({ page_should: "offer", answers: ["Dissatisfied"] })).toBe(false);
  expect(met({ page_should: "have_selected", answers: ["dissatisfied"] })).toBe(true);
  expect(met({ page_should: "have_selected", answers: [] })).toBe(false);
  expect(met({ page_should: "hold_text", length: 5 })).toBe(true);
  expect(met({ page_should: "show_progress_of_at_least", percent: 38 })).toBe(true);
  expect(met({ page_should: "show_progress_of_at_least", percent: 39 })).toBe(false);
  expect(progress({ lines: [] })).toBeNull();
});

test("the page reads like a page", () => {
  expect(pageAsText(view)).toBe('Dove 38 % completed\nL’équipage du train\n10 = Not at all likely\n(x) Dissatisfied\n( ) Very satisfied\n{text field, 5 characters: "hello"}\n<Next>');
  expect(plain("  A\u00a0B “c” ")).toBe('a b "c"');
});
