// What helps the visitor: three easy surveys to start with, and two hints for each planted bug.

import { CLEAN_SURVEY } from "../src/survey/survey.ts";
import type { Lang } from "../src/survey/types.ts";

/** The easy start, in the order it is played. */
export const EASY = [
  { id: "scale-ends-swapped", lead: "Take the survey like a passenger. The bug shows up early." },
  { id: "route-always-first", lead: "Same survey, another bug. Your answers can matter." },
  { id: "french-leftover", lead: "Last easy one, further in. The survey speaks two languages." },
];
const ANSWERS = [
  { id: "french-leftover", text: "An answer is in the wrong language" },
  { id: "scale-ends-swapped", text: "The 0 to 10 scale is upside down" },
  { id: "back-forgets", text: "Going back erases your answer" },
  { id: "route-always-first", text: "It names the wrong train" },
  { id: "progress-drops", text: "The progress goes backwards" },
  { id: "arrival-skippable", text: "You can skip a required question" },
];
/** Four answers for each easy survey. A bug found before does not come back as a choice. */
export const answersAt = (at: number) => ANSWERS.filter(({ id }) => !EASY.slice(0, at).some((e) => e.id === id)).slice(0, 4);

/** How to get to the bug, then the question where it shows. */
const HINTS: Record<string, [way: string, question: string]> = {
  "route-missing": ["it is there before your first click.", "route"],
  "route-placeholder": ["go all the way to the end.", "thanks"],
  "route-always-first": ["do not take the first train of the list.", "recommend"],
  "scale-ends-swapped": ["stay in English. One answer is enough to get there.", "recommend"],
  "six-not-asked": ["try several scores, and watch which question comes next.", "recommend"],
  "eight-asked": ["try several scores, and watch which question comes next.", "recommend"],
  "informed-too-early": ["arrive late, but not too late.", "arrival"],
  "hostile-note": ["arrive late, but not too late.", "arrival"],
  "none-with-others": ["tick more than one box where you can.", "services"],
  "shower-not-rated": ["use every service on board, then count the questions about them.", "services"],
  "bike-scale-reversed": ["use every service on board, then compare the questions about them.", "satisfaction_bike"],
  "email-unchecked": ["let the company contact you.", "email"],
  "arrival-skippable": ["press Next without an answer, on every page.", "arrival"],
  "optional-blocks": ["give a low score, and have nothing to add.", "fix_first"],
  "back-forgets": ["answer, go on, then use the Back button.", "recommend"],
  "progress-drops": ["keep an eye on the percentage at the top.", "contact"],
  "french-leftover": ["take it in French.", "services"],
  "french-meaning": ["take it in French, and compare it with the English.", "services"],
  "comment-cut": ["give a low score, and write a long comment.", "fix_first"],
};

function page(id: string, lang: Lang) {
  if (id === "thanks") return "the thank-you page";
  const [start, rest] = CLEAN_SURVEY.questions.find((q) => q.id === id)!.text[lang].split("[route]") as [string, string?];
  return `the page “${rest ? `${start.trim()}…` : start.replace(/\?.*$/, "?")}”`;
}

/** The first wrong answer gives the way, the next ones the page. A survey without a bug has no place to point at. */
export function hint(id: string, misses: number, lang: Lang): string {
  const found = HINTS[id];
  if (!found) return "Hint: four of the 23 surveys have no bug.";
  // The French title of that page is the bug itself: only the English one can be found on the screen.
  return misses < 2 ? `Hint: ${found[0]}` : `Hint: look at ${page(found[1], id === "french-meaning" ? "en" : lang)}.`;
}
