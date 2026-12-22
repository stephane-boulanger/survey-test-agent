// Before a report is replayed, its words are checked. The agent may only expect words that exist: in the specification
// or on a page it has seen. Without this, its own translation of a French answer would always look like a bug.
// Selected answers are not checked.

import { plain, progress, texts, controls, wholeWords, type View } from "../browser/view.ts";
import { specText } from "../survey/spec.ts";
import type { Expectation, ReportedExpectation } from "./expectation.ts";
import type { SeenPage } from "./walk.ts";

const wordsOf = (view: View) => [...texts(view), ...controls(view).flatMap((c) => [c.name, ...(c.options ?? [])])];

/** The expectation a test can check, or why the report cannot be checked. */
export function checkable(reported: ReportedExpectation, page: SeenPage, pages: SeenPage[]): { expectation: Expectation } | { problem: string } {
  if (reported.page_should === "keep_text") {
    const text = page.steps.slice(page.steps.findLastIndex((s) => s.do === "press") + 1).findLast((s) => s.do === "write")?.text;
    return text ? { expectation: { page_should: "hold_text", length: text.length } } : { problem: `Nothing was written on page ${page.number}. Write the text, end the call to play there, and report the page it returns.` };
  }
  const problem = wordingProblem(reported, pages);
  return problem ? { problem } : { expectation: reported };
}

function wordingProblem(expectation: Expectation, pages: SeenPage[]): string | null {
  if (expectation.page_should === "show_progress_of_at_least") {
    return pages.some((p) => progress(p.view) === expectation.percent) ? null : `No page you have seen shows ${expectation.percent}%. Give the progress of the page before.`;
  }
  const expected = expectation.page_should === "show" || expectation.page_should === "not_show" ? [expectation.text] : expectation.page_should === "offer" ? expectation.answers : [];
  if (expected.some((text) => !plain(text))) return "The expected text is empty.";
  const known = [plain(specText()), ...new Set(pages.flatMap((p) => wordsOf(p.view)).map(plain))];
  const unknown = expected.find((text) => {
    const pattern = new RegExp(wholeWords(plain(text)), "u");
    return !known.some((words) => pattern.test(words));
  });
  if (unknown === undefined) return null;
  return `"${unknown}" is neither in the specification nor on a page you have seen, so it cannot be expected word for word. Expect a shorter text that is, or use not_show with the wrong text copied from the page.`;
}
