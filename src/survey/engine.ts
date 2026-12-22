// What the survey does with a click, with no page involved: which question comes next, what an answer changes,
// what stops the respondent. The page only draws the state this file returns.

import type { Answers, Lang, Question, Survey } from "./types.ts";

export const THANKS = "thanks";

export interface State {
  lang: Lang;
  /** Id of the question on screen, or "thanks". */
  at: string;
  answers: Answers;
  message: "missing" | "email" | null;
  /** The route on the first press of "Next", for a survey that never updates it (see pipesRoute). */
  firstSentRoute?: string;
}

export const start = (survey: Survey, lang: Lang): State => ({ lang, at: survey.questions[0]!.id, answers: {}, message: null });

const isAsked = (question: Question, answers: Answers) => !question.askIf || question.askIf.anyOf.some((id) => (answers[question.askIf!.question] ?? []).includes(id));

export const questionAt = (survey: Survey, state: State) => survey.questions.find((q) => q.id === state.at);

export function choose(survey: Survey, state: State, optionId: string): State {
  const question = questionAt(survey, state);
  if (!question || (question.kind !== "single" && question.kind !== "multi")) return state;
  const current = state.answers[question.id] ?? [];
  let next: string[];
  if (question.kind === "single") next = [optionId];
  else if (current.includes(optionId)) next = current.filter((id) => id !== optionId);
  else {
    const exclusive = new Set(question.options.filter((o) => o.exclusive).map((o) => o.id));
    const kept = !survey.behaviour.clearsExclusive ? current : exclusive.has(optionId) ? [] : current.filter((id) => !exclusive.has(id));
    next = [...kept, optionId];
  }
  return { ...state, answers: { ...state.answers, [question.id]: next }, message: null };
}

export function write(survey: Survey, state: State, text: string): State {
  const question = questionAt(survey, state);
  if (!question || (question.kind !== "text" && question.kind !== "email")) return state;
  return { ...state, answers: { ...state.answers, [question.id]: text ? [text.slice(0, question.maxLength)] : [] }, message: null };
}

const ATOM = "[a-z0-9!#$%&'*+/=?^_`{|}~-]+";
const HOST = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
const EMAIL = new RegExp(`^${ATOM}(?:\\.${ATOM})*@(?:${HOST}\\.)+[a-z]{2,}$`, "i");
/** Dot-separated words, one @, a domain that ends in letters. Spaces around the address are ignored. */
export const isEmail = (text: string) => EMAIL.test(text.trim());

export function next(survey: Survey, state: State): State {
  const question = questionAt(survey, state);
  if (!question) return state;
  const answer = state.answers[question.id] ?? [];
  if (question.required && answer.length === 0) return { ...state, message: "missing" };
  if (question.kind === "email" && survey.behaviour.checksEmail && !isEmail(answer[0] ?? "")) return { ...state, message: "email" };
  const following = survey.questions.slice(survey.questions.indexOf(question) + 1).find((q) => isAsked(q, state.answers));
  const firstSentRoute = state.firstSentRoute ?? (question === survey.questions[0] ? answer[0] : undefined);
  return { ...state, at: following?.id ?? THANKS, message: null, firstSentRoute };
}

export function back(survey: Survey, state: State): State {
  const question = questionAt(survey, state);
  if (!question) return state;
  const previous = survey.questions.slice(0, survey.questions.indexOf(question)).findLast((q) => isAsked(q, state.answers) && !(survey.behaviour.backSkipsConditional && q.askIf));
  if (!previous) return state;
  const answers = survey.behaviour.keepsAnswersOnBack ? state.answers : Object.fromEntries(Object.entries(state.answers).filter(([id]) => id !== previous.id));
  return { ...state, at: previous.id, answers, message: null };
}

/** [route] replaced by the route the respondent chose. */
export function fill(survey: Survey, state: State, text: string): string {
  const route = survey.questions[0];
  if (survey.behaviour.pipesRoute === "never" || route?.kind !== "single") return text;
  const { pipesRoute } = survey.behaviour;
  const id = pipesRoute === "first" ? route.options[0]!.id : pipesRoute === "first_sent" ? state.firstSentRoute : state.answers[route.id]?.[0];
  const chosen = route.options.find((o) => o.id === id);
  return chosen ? text.replaceAll("[route]", chosen.label[state.lang]) : text;
}
