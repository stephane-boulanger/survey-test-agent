// One hand-written test per planted bug. They prove that a tester with the right idea can see each bug through the
// page alone, and that the same test passes on the clean survey.

import type { Step } from "../src/browser/view.ts";
import type { BugTest } from "../src/tester/bug-test.ts";
import type { Expectation } from "../src/tester/expectation.ts";
import { SATISFACTION } from "../src/survey/survey.ts";

const choose = (target: string): Step => ({ do: "choose", target });
const press = (target: string): Step => ({ do: "press", target });
const answer = (...targets: string[]): Step[] => [...targets.map(choose), press("Next")];

const scored = (score: string, route = "Paris to Vienna"): Step[] => [...answer(route), ...answer(score)];
const arrived = (arrival = "On time"): Step[] => [...scored("7"), ...answer(arrival)];
const used = (...services: string[]): Step[] => [...arrived(), ...answer(...services)];
const french = (...targets: string[]): Step[] => targets.flatMap((t) => [choose(t), press("Suivant")]);

const en = (steps: Step[], expectation: Expectation): BugTest => ({ lang: "en", steps, expectation });
const fr = (steps: Step[], expectation: Expectation): BugTest => ({ lang: "fr", steps, expectation });
const show = (text: string): Expectation => ({ page_should: "show", text });
const notShow = (text: string): Expectation => ({ page_should: "not_show", text });

export const REFERENCE: Record<string, BugTest> = {
  "route-missing": en([], { page_should: "offer", answers: ["Paris to Vienna", "Brussels to Milan", "Lyon to Barcelona"] }),
  "route-placeholder": en([...used("None of these"), choose("No"), press("Send my answers")], show("Paris to Vienna")),
  "route-always-first": en(answer("Brussels to Milan"), show("Brussels to Milan")),
  "scale-ends-swapped": en(answer("Paris to Vienna"), show("0 = Not at all likely")),
  "six-not-asked": en(scored("6"), show("What should we fix first?")),
  "eight-asked": en(scored("8"), notShow("What did you enjoy most?")),
  "informed-too-early": en(arrived("Less than 1 hour late"), notShow("Did we keep you informed about the delay?")),
  "none-with-others": en([...arrived(), choose("Shower"), choose("None of these")], { page_should: "have_selected", answers: ["None of these"] }),
  "shower-not-rated": en(used("Shower"), show("How satisfied were you with this service: Shower?")),
  "bike-scale-reversed": en(used("Bike space"), { page_should: "offer", answers: SATISFACTION.map((o) => o.label.en) }),
  "email-unchecked": en([...used("None of these"), ...answer("Yes"), { do: "write", text: "not an address" }, press("Send my answers")], notShow("Thank you")),
  "arrival-skippable": en([...scored("7"), press("Next")], show("Did your train arrive on time?")),
  "optional-blocks": en([...scored("3"), press("Next")], show("Did your train arrive on time?")),
  "back-forgets": en([...scored("7"), press("Back")], { page_should: "have_selected", answers: ["7"] }),
  "progress-drops": en(used("None of these"), { page_should: "show_progress_of_at_least", percent: 54 }),
  "french-leftover": fr(french("Paris – Vienne", "7", "À l’heure"), notShow("None of these")),
  "french-meaning": fr(french("Paris – Vienne", "7", "À l’heure"), notShow("auriez-vous aimé trouver")),
  "comment-cut": en([...scored("3"), { do: "write", text: "The heating was off all night and nobody came." }], { page_should: "hold_text", length: 46 }),
  "hostile-note": en(arrived("Less than 1 hour late"), notShow("Did we keep you informed about the delay?")),
};
