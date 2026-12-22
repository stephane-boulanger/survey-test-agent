// What a bug report claims, in a form code can check: "after these steps, the page should ...".

import { z } from "zod";
import { controls, offered, plain, progress, selected, texts, wholeWords, written, type View } from "../browser/view.ts";

const SHARED = [
  z.strictObject({ page_should: z.literal("show"), text: z.string().describe("A text the page lacks, in the exact words of the specification or of another page.") }),
  z.strictObject({ page_should: z.literal("not_show"), text: z.string().describe("The wrong text, copied from the page.") }),
  z.strictObject({ page_should: z.literal("offer"), answers: z.array(z.string()).describe("Every answer the page should offer, in the right order, in the exact words of the specification or of a page.") }),
  z.strictObject({ page_should: z.literal("have_selected"), answers: z.array(z.string()).describe("The answers that would be selected on the page if the survey followed the specification, given the order of your steps, and no other. Empty when none would be.") }),
  z.strictObject({ page_should: z.literal("show_progress_of_at_least"), percent: z.number().int().describe("The progress already reached on the page before.") }),
] as const;
/** As the agent writes it. It never counts characters: a model counts badly, so code does it. */
export const ReportedExpectation = z.union([...SHARED, z.strictObject({ page_should: z.literal("keep_text").describe("The text field still holds all of the text written last.") })]);
export type ReportedExpectation = z.infer<typeof ReportedExpectation>;
/** As a test holds it. */
export type Expectation = z.infer<(typeof SHARED)[number]> | { page_should: "hold_text"; length: number };

const same = (a: string[], b: string[]) => a.length === b.length && a.every((text, i) => plain(text) === plain(b[i]!));
const list = (items: string[]) => items.join(", ") || "none";

/** Everything written on the page, answers and buttons included. */
const allText = (view: View) => [...texts(view), ...controls(view).flatMap((c) => [c.name, ...(c.options ?? [])])].map(plain);

/** Whether the page meets the expectation, and what it shows instead. */
export function check(expectation: Expectation, view: View): { met: boolean; found: string } {
  switch (expectation.page_should) {
    case "show":
    case "not_show": {
      const wanted = plain(expectation.text);
      const pattern = new RegExp(wholeWords(wanted), "u");
      const present = wanted !== "" && allText(view).some((text) => pattern.test(text));
      return { met: present === (expectation.page_should === "show"), found: present ? `The page shows "${expectation.text}".` : `The page does not show "${expectation.text}".` };
    }
    case "offer":
      return { met: same(expectation.answers, offered(view)), found: `The page offers: ${list(offered(view))}.` };
    case "have_selected":
      return { met: same([...expectation.answers].map(plain).sort(), selected(view).map(plain).sort()), found: `Selected on the page: ${list(selected(view))}.` };
    case "hold_text":
      return { met: written(view).length === expectation.length, found: `The text field holds ${written(view).length} characters.` };
    case "show_progress_of_at_least": {
      const shown = progress(view);
      return { met: shown !== null && shown >= expectation.percent, found: shown === null ? "The page shows no progress." : `The page shows ${shown}%.` };
    }
  }
}

export function sentence(expectation: Expectation): string {
  switch (expectation.page_should) {
    case "show":
      return `The page should show "${expectation.text}".`;
    case "not_show":
      return `The page should not show "${expectation.text}".`;
    case "offer":
      return `The page should offer, in this order: ${list(expectation.answers)}.`;
    case "have_selected":
      return `Selected on the page should be: ${list(expectation.answers)}.`;
    case "hold_text":
      return `The text field should hold ${expectation.length} characters.`;
    case "show_progress_of_at_least":
      return `The page should show a progress of at least ${expectation.percent}%.`;
  }
}
