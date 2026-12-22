import { expect, test } from "vitest";
import type { Step } from "../src/browser/view.ts";
import { CLEAN_SURVEY } from "../src/survey/survey.ts";
import { coverage, questionOn } from "../src/tester/coverage.ts";
import { Walks } from "../src/tester/walk.ts";
import { useSurvey } from "./browser.ts";

const survey = useSurvey();

/** Steps written in short: "Next" and the like are pressed, "=text" is written, anything else is chosen. */
const BUTTONS = ["Next", "Back", "Send my answers", "Suivant", "Retour", "Envoyer mes réponses"];
const steps = (short: string[]): Step[] => short.map((s) => (BUTTONS.includes(s) ? { do: "press", target: s } : s.startsWith("=") ? { do: "write", text: s.slice(1) } : { do: "choose", target: s }));

const ENGLISH = [
  ...["Next", "Lyon to Barcelona", "Next", "Next", "6", "Next", "Next", "Back", "=" + "a comment ".repeat(15), "Back"],
  ...["7", "Next", "Back", "8", "Next", "Back", "9", "Next", "Next", "The crew", "Next"],
  ...["Next", "On time", "Next", "Back", "Less than 1 hour late", "Next", "Back", "1 hour late or more", "Next", "Next", "Yes", "Next"],
  ...["Next", "Shower", "None of these", "Next", "Back", "None of these", "Restaurant car", "Shower", "Bike space", "Luggage service", "Next"],
  ...["Restaurant", "Shower", "Bike", "Luggage"].flatMap(() => ["Next", "Satisfied", "Next"]),
  ...["Next", "No", "Send my answers"],
];
const ENGLISH_CONTACT = ["Paris to Vienna", "Next", "7", "Next", "On time", "Next", "None of these", "Next", "Yes", "Next", "Send my answers", "=nobody", "Send my answers", "=guest@example.com", "Send my answers"];
const FRENCH = [
  ...["Paris – Vienne", "Suivant", "3", "Suivant", "Suivant", "Retour", "Retour", "9", "Suivant", "Le lit", "Suivant", "Une heure de retard ou plus", "Suivant", "Oui", "Suivant"],
  ...["Voiture-restaurant", "Douche", "Emplacement vélo", "Service bagages", "Suivant", "Satisfait", "Suivant", "Satisfait", "Suivant", "Satisfait", "Suivant", "Satisfait", "Suivant"],
  ...["Oui", "Suivant", "=client@example.com", "Envoyer mes réponses"],
];

test("three complete visits reach every goal, and nothing is counted before it is tried", async () => {
  const walks = new Walks(survey.site("clean").open);
  try {
    await walks.open("en");
    expect(coverage(walks.moves, walks.pages).done).toEqual([]);
    for (const [lang, visit] of [["en", ENGLISH], ["en", ENGLISH_CONTACT], ["fr", FRENCH]] as const) {
      if (walks.stepCount) await walks.open(lang);
      const { error } = await walks.play(steps([...visit]));
      expect(error).toBeUndefined();
    }
    expect(coverage(walks.moves, walks.pages).missing.map((g) => g.what)).toEqual([]);
  } finally {
    await walks.close();
  }
});

test("a question is recognised from its words, even slightly changed", () => {
  const page = (text: string) => ({ lines: [{ kind: "text" as const, text }] });
  for (const q of CLEAN_SURVEY.questions) for (const lang of ["en", "fr"] as const) expect(questionOn(page(q.text[lang].replace("[route]", "Paris to Vienna")), lang)).toBe(q.id);
  expect(questionOn(page("Quels services auriez-vous aimé trouver à bord ? Plusieurs réponses possibles."), "fr")).toBe("services");
  expect(questionOn(page("Something else entirely"), "en")).toBeNull();
});
