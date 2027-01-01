// Four bugs planted in the Norvane Bank survey, to measure what the agent finds. Each is a small slip of someone
// in a hurry in a survey tool, and each breaks a written rule of bank/spec.ts.

import type { ChoiceQuestion, Survey } from "../src/survey/types.ts";
import { BANK_SURVEY } from "./survey.ts";

export interface PlantedBug {
  id: string;
  /** One sentence for a reader who is not technical. */
  title: string;
  /** The rules of bank/spec.ts that it breaks. */
  breaks: string[];
  edit: (survey: Survey) => void;
}

const find = (survey: Survey, id: string) => {
  const question = survey.questions.find((q) => q.id === id);
  if (!question) throw new Error(`No question "${id}"`);
  return question;
};

export const PLANTED: PlantedBug[] = [
  {
    // A condition set one score too far. Seen with a score of 7 only.
    id: "improve-at-7",
    title: "A customer who gives a score of 7 is asked what to improve, a question meant for scores of 0 to 6.",
    breaks: ["R5"],
    edit: (survey) => void find(survey, "improve").askIf!.anyOf.push("7"),
  },
  {
    // A scale pasted from a template that starts with the best answer. Seen after Yes to "Did you contact customer service".
    id: "service-scale-reversed",
    title: "The answers about customer service go from the best to the worst instead of from the worst to the best.",
    breaks: ["R10"],
    edit: (survey) => void (find(survey, "service") as ChoiceQuestion).options.reverse(),
  },
  {
    // A sentence taken from a marketing form. Seen in French only.
    id: "french-contact-offers",
    title: "In French, the customer is asked to accept contact about the bank's offers, not about their answers.",
    breaks: ["R19"],
    edit: (survey) => void (find(survey, "contact").text.fr = "Pouvons-nous vous contacter au sujet de nos offres ?"),
  },
  {
    // The "required" setting left off. Seen when the customer presses Next without an answer.
    id: "app-not-required",
    title: "The question about the mobile app can be skipped without an answer, although it is required.",
    breaks: ["R16"],
    edit: (survey) => void (find(survey, "app").required = false),
  },
];

/** A copy of the survey with only these bugs planted. */
export function withBugs(ids: string[]): Survey {
  const survey = JSON.parse(JSON.stringify(BANK_SURVEY)) as Survey;
  for (const id of ids) {
    const bug = PLANTED.find((b) => b.id === id);
    if (!bug) throw new Error(`No planted bug "${id}"`);
    bug.edit(survey);
  }
  return survey;
}

export const SURVEY_WITH_BUGS = withBugs(PLANTED.map((b) => b.id));
