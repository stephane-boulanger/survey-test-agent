// The whole series: one test for each thing the rules promise, written from the rules and the clean survey before any
// bug was planted. It is run again after each correction, to see that nothing else broke. No model writes any of it.

import type { Step } from "../src/browser/view.ts";
import { choose, next, questionAt, start, THANKS, write, type State } from "../src/survey/engine.ts";
import type { Lang, Survey } from "../src/survey/types.ts";
import type { BugTest } from "../src/tester/bug-test.ts";
import type { Expectation } from "../src/tester/expectation.ts";
import { BANK_SURVEY as SURVEY } from "./survey.ts";

export interface Check {
  requirement: string;
  title: string;
  test: BugTest;
}
type Given = Record<string, string[]>;

export const BUTTONS = {
  en: { next: "Next page", last: "Submit", back: "Previous page", close: "Close" },
  fr: { next: "Page suivante", last: "Envoyer", back: "Page précédente", close: "Fermer" },
};
const USUAL: Given = { recommend: ["8"], liked: ["app"], app: ["4"], support: ["no"], channel: ["chat"], solved: ["once"], service: ["4"], products: ["savings"], fees: ["yes"], contact: ["no"], email: ["name@example.com"], improve: [] };

const textOf = (id: string, lang: Lang) => (id === THANKS ? SURVEY.thanks : SURVEY.questions.find((q) => q.id === id)!.text)[lang];
const label = (survey: Survey, id: string, option: string, lang: Lang) => {
  const q = survey.questions.find((x) => x.id === id)!;
  return "options" in q ? q.options.find((o) => o.id === option)!.label[lang] : "";
};

/** The steps of one answer, without the press that sends it. */
const answering = (id: string, answer: string[], lang: Lang): Step[] => {
  const { kind } = SURVEY.questions.find((q) => q.id === id)!;
  return kind === "text" || kind === "email" ? answer.map((text) => ({ do: "write", text })) : answer.map((option) => ({ do: "choose", target: label(SURVEY, id, option, lang) }));
};
const send = (id: string, lang: Lang): Step => ({ do: "press", target: id === "email" ? BUTTONS[lang].last : BUTTONS[lang].next });

/** The steps from the first page to a question, with the usual answers unless told otherwise. */
export function pathTo(target: string, lang: Lang, given: Given = {}): Step[] {
  const answers = { ...USUAL };
  for (let q = SURVEY.questions.find((x) => x.id === target); q?.askIf; q = SURVEY.questions.find((x) => x.id === q!.askIf!.question)) answers[q.askIf.question] = [q.askIf.anyOf[0]!];
  Object.assign(answers, given);
  const steps: Step[] = [];
  let state: State = start(SURVEY, lang);
  while (state.at !== target) {
    const q = questionAt(SURVEY, state);
    if (!q) throw new Error(`No way to ${target}.`);
    const answer = answers[q.id]!;
    steps.push(...answering(q.id, answer, lang), send(q.id, lang));
    for (const one of answer) state = q.kind === "text" || q.kind === "email" ? write(SURVEY, state, one) : choose(SURVEY, state, one);
    const at = state.at;
    state = next(SURVEY, state);
    if (state.at === at) throw new Error(`Stuck on ${at} on the way to ${target}.`);
  }
  return steps;
}

const shows = (id: string, lang: Lang): Expectation => ({ page_should: "show", text: textOf(id, lang) });
const check = (requirement: string, title: string, lang: Lang, steps: Step[], expectation: Expectation): Check => ({ requirement, title, test: { lang, steps, expectation } });
const after = (id: string, answer: string, leadsTo: string, requirement: string, title: string) => check(requirement, title, "en", [...pathTo(id, "en"), ...answering(id, [answer], "en"), send(id, "en")], shows(leadsTo, "en"));

const LANGS = ["en", "fr"] as const;
const RULE: Record<string, string> = { recommend: "R2", improve: "R3", liked: "R4", app: "R6", support: "R7", channel: "R8", solved: "R9", service: "R10", products: "R11", fees: "R13", contact: "R14", email: "R14" };
const LONG = "a".repeat(350);

export const CHECKS: Check[] = [
  ...SURVEY.questions.flatMap((q) => LANGS.map((lang) => check(lang === "en" ? RULE[q.id]! : "R19", `The ${q.id} question, in ${lang === "en" ? "English" : "French"}`, lang, pathTo(q.id, lang), shows(q.id, lang)))),
  ...SURVEY.questions.flatMap((q) => ("options" in q ? LANGS.map((lang) => check(lang === "en" ? RULE[q.id]! : "R1", `The answers of ${q.id}, in ${lang === "en" ? "English" : "French"}`, lang, pathTo(q.id, lang), { page_should: "offer", answers: q.options.map((o) => o.label[lang]) })) : [])),
  ...LANGS.flatMap((lang) => SURVEY.questions[0]!.kind === "single" ? SURVEY.questions[0]!.legend!.map((line, i) => check("R2", `What ${i * 10} means, in ${lang === "en" ? "English" : "French"}`, lang, [], { page_should: "show", text: line[lang] })) : []),
  ...LANGS.map((lang) => check("R1", `The thank-you page, in ${lang === "en" ? "English" : "French"}`, lang, pathTo(THANKS, lang), shows(THANKS, lang))),
  ...["0", "6"].map((score) => after("recommend", score, "improve", "R3", `A score of ${score} leads to “What should we improve first?”`)),
  ...["7", "8"].map((score) => after("recommend", score, "app", "R5", `A score of ${score} leads straight to the app question`)),
  ...["9", "10"].map((score) => after("recommend", score, "liked", "R4", `A score of ${score} leads to “What do you like most about us?”`)),
  after("support", "yes", "channel", "R7", "Customer service contacted: three more questions"),
  after("support", "no", "products", "R7", "Customer service not contacted: none of them"),
  after("products", "card", "fees", "R13", "A credit card leads to the question about its fees"),
  ...["savings", "loan", "none"].map((id) => after("products", id, "contact", "R13", `${label(SURVEY, "products", id, "en")}: no question about credit card fees`)),
  after("contact", "yes", "email", "R14", "Contact accepted: the email address is asked"),
  after("contact", "no", THANKS, "R14", "Contact refused: no email address"),
  check("R12", "“None of these” clears the products", "en", [...pathTo("products", "en"), ...answering("products", ["savings", "none"], "en")], { page_should: "have_selected", answers: [label(SURVEY, "products", "none", "en")] }),
  check("R3", "A comment is cut at 300 characters", "en", [...pathTo("improve", "en"), { do: "write", text: LONG }], { page_should: "hold_text", length: 300 }),
  check("R3", "The comment can be left empty", "en", [...pathTo("improve", "en"), send("improve", "en")], shows("app", "en")),
  check("R15", "An invalid email address is refused", "en", [...pathTo("email", "en"), { do: "write", text: "name@example" }, send("email", "en"), { do: "press", target: BUTTONS.en.close }], shows("email", "en")),
  check("R15", "A valid email address is accepted", "en", [...pathTo("email", "en"), { do: "write", text: "name@example.com" }, send("email", "en")], shows(THANKS, "en")),
  ...SURVEY.questions.filter((q) => q.required).map((q) => check("R16", `The ${q.id} question cannot be skipped`, "en", [...pathTo(q.id, "en"), send(q.id, "en"), { do: "press", target: BUTTONS.en.close }], shows(q.id, "en"))),
  check("R17", "Back shows the answer given", "en", [...pathTo("support", "en", { app: ["2"] }), { do: "press", target: BUTTONS.en.back }], { page_should: "have_selected", answers: [label(SURVEY, "app", "2", "en")] }),
];
