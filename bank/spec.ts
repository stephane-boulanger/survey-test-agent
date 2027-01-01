// The rules of the Norvane Bank survey, given to the agent in place of those of the first survey.

import type { Requirement } from "../src/survey/spec.ts";

export type { Requirement };
const SATISFACTION = "Very dissatisfied, Dissatisfied, Neither satisfied nor dissatisfied, Satisfied, Very satisfied";
const lines = [
  "The survey is offered in English and in French. Every text on a page is in the language of the survey, except the company name, Norvane Bank, which is never translated.",
  "The first question asks how likely the customer is to recommend Norvane Bank. It uses a scale from 0 to 10, where 0 means “Not at all likely” and 10 means “Extremely likely”.",
  "A score from 0 to 6 leads to the question “What should we improve first?”. It is optional and accepts a text of up to 300 characters.",
  "A score of 9 or 10 leads to the question “What do you like most about us?”. It accepts several answers: The mobile app, The fees, Customer service, Security.",
  "A score of 7 or 8 leads to neither “What should we improve first?” nor “What do you like most about us?”.",
  `“How satisfied are you with the mobile app?” is asked to everyone. It offers five answers, from the worst to the best: ${SATISFACTION}.`,
  "“Did you contact customer service in the last 3 months?” is asked to everyone. Only a customer who answers Yes gets the next three questions, in this order: “How did you contact us?”, “Was your problem solved?”, “How satisfied are you with customer service?”.",
  "“How did you contact us?” offers three answers in this order: By chat, By phone, By email.",
  "“Was your problem solved?” offers three answers in this order: Yes, the first time; Yes, after several contacts; No, not yet.",
  `“How satisfied are you with customer service?” offers five answers, from the worst to the best: ${SATISFACTION}.`,
  "“Which of these do you have with us?” is asked to everyone and accepts several answers: Savings account, Credit card, Home loan, None of these.",
  "“None of these” cannot be selected together with a product: selecting it clears the products, and no product can be selected until “None of these” is cleared.",
  "“Are the fees on your credit card clear?” is asked only to a customer who has a credit card. It offers three answers in this order: Yes, all of them; Only some of them; No.",
  "“May we contact you about your answers?” is asked to everyone. The email address is asked only when the customer answers Yes.",
  "The email address must have a valid format. With an invalid one, the survey stays on the question and says so.",
  "Every question is required except “What should we improve first?”. Without an answer, the survey stays on the question and says so.",
  "Going back shows the previous question with its answer still selected.",
  "The progress shown never goes down when the customer moves forward.",
  "The French survey has the same meaning as the English one, question by question and answer by answer.",
];

export const REQUIREMENTS: Requirement[] = lines.map((text, i) => ({ id: `R${i + 1}`, text }));
export const REQUIREMENT_IDS = REQUIREMENTS.map((r) => r.id);
export const specText = () => REQUIREMENTS.map((r) => `${r.id}. ${r.text}`).join("\n");
