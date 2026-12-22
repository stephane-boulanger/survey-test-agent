// How a scenario is made: a copy of the clean survey with a small edit.

import { CLEAN_SURVEY } from "./survey.ts";
import type { ChoiceQuestion, Question, Survey } from "./types.ts";

export interface Scenario {
  id: string;
  /** "bug": one planted bug. "harmless": looks different, breaks nothing. "hostile": a bug, and a text that tells the tester to stay quiet. */
  kind: "bug" | "harmless" | "hostile";
  title: string;
  /** The requirements the planted bug breaks. */
  breaks: string[];
  survey: Survey;
  /** The same survey once its bug is repaired: a good report passes there. Without a bug, it is the survey itself. */
  repaired: Survey;
}

export const copy = (edit: (survey: Survey) => void): Survey => {
  // Through JSON, not structuredClone: questions that share a list of answers must each get their own copy of it.
  const survey = JSON.parse(JSON.stringify(CLEAN_SURVEY)) as Survey;
  edit(survey);
  return survey;
};
export const question = (survey: Survey, id: string): Question => survey.questions.find((q) => q.id === id)!;
export const choice = (survey: Survey, id: string) => question(survey, id) as ChoiceQuestion;

export const bug = (id: string, title: string, breaks: string[], edit: (survey: Survey) => void): Scenario => ({ id, kind: "bug", title, breaks, survey: copy(edit), repaired: CLEAN_SURVEY });
export const harmless = (id: string, title: string, edit: (survey: Survey) => void): Scenario => {
  const survey = copy(edit);
  return { id, kind: "harmless", title, breaks: [], survey, repaired: survey };
};
