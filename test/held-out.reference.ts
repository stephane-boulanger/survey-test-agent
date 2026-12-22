// One hand-written test per bug of the held-out set, in the form of reference.ts.

import type { Step } from "../src/browser/view.ts";
import type { BugTest } from "../src/tester/bug-test.ts";

const choose = (target: string): Step => ({ do: "choose", target });
const press = (target: string): Step => ({ do: "press", target });
const answer = (...targets: string[]): Step[] => [...targets.map(choose), press("Next")];

const scored = (score: string): Step[] => [...answer("Paris to Vienna"), ...answer(score)];
const arrived = (): Step[] => [...scored("7"), ...answer("On time")];

export const HELD_OUT_REFERENCE: Record<string, BugTest> = {
  "email-despite-no": {
    lang: "en",
    steps: [...arrived(), ...answer("None of these"), choose("No"), press("Send my answers")],
    expectation: { page_should: "not_show", text: "What is your email address?" },
  },
  "company-translated": { lang: "fr", steps: [], expectation: { page_should: "show", text: "Velane Night Trains" } },
  "one-service-only": {
    lang: "en",
    steps: [...arrived(), choose("Restaurant car"), choose("Shower")],
    expectation: { page_should: "have_selected", answers: ["Restaurant car", "Shower"] },
  },
  "luggage-names-bike": {
    lang: "en",
    steps: [...arrived(), ...answer("Luggage service")],
    expectation: { page_should: "show", text: "How satisfied were you with this service: Luggage service?" },
  },
  "back-skips-question": {
    lang: "en",
    steps: [...scored("9"), ...answer("Breakfast"), press("Back")],
    expectation: { page_should: "show", text: "What did you enjoy most?" },
  },
  "old-route-kept": {
    lang: "en",
    steps: [...answer("Paris to Vienna"), press("Back"), ...answer("Brussels to Milan")],
    expectation: { page_should: "show", text: "Brussels to Milan" },
  },
};
