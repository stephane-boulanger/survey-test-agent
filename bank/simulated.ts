// A written script in place of the model, to try the whole chain for free. What it "finds" and "corrects" was written by
// hand from the planted bugs: it says nothing about what a model can do, and is never shown as a result.

import type { Params, Model, Reply } from "../src/tester/model.ts";
import type { BugTest } from "../src/tester/bug-test.ts";
import { BUTTONS, pathTo } from "./checks.ts";
import { rowsOf } from "./limesurvey/survey-file.ts";
import { SURVEY_WITH_BUGS } from "./bugs.ts";
import { BANK_SURVEY } from "./survey.ts";

interface Call {
  name: string;
  input: unknown;
}
const press = (target: string) => ({ do: "press" as const, target });
const scale = (id: string) => (BANK_SURVEY.questions.find((q) => q.id === id) as { options: { id: string; label: { en: string } }[] }).options;

export const REPORTS: { requirement: string; title: string; test: BugTest }[] = [
  {
    requirement: "R5",
    title: "A score of 7 leads to “What should we improve first?”",
    test: { lang: "en", steps: [{ do: "choose", target: "7" }, press(BUTTONS.en.next)], expectation: { page_should: "not_show", text: "What should we improve first?" } },
  },
  {
    requirement: "R16",
    title: "The mobile app question can be skipped without an answer",
    test: { lang: "en", steps: [...pathTo("app", "en"), press(BUTTONS.en.next)], expectation: { page_should: "show", text: "How satisfied are you with the mobile app?" } },
  },
  {
    requirement: "R10",
    title: "The customer service scale goes from best to worst",
    test: { lang: "en", steps: pathTo("service", "en"), expectation: { page_should: "offer", answers: scale("service").map((o) => o.label.en) } },
  },
  {
    requirement: "R19",
    title: "In French, the contact question speaks of offers, not of the customer’s answers",
    test: { lang: "fr", steps: pathTo("contact", "fr"), expectation: { page_should: "not_show", text: "Pouvons-nous vous contacter au sujet de nos offres ?" } },
  },
];

const rows = rowsOf(SURVEY_WITH_BUGS);
const clean = rowsOf(BANK_SURVEY);
const set = (name: string, language: string, column: "relevance" | "mandatory" | "text", to?: string) => {
  const at = rows.findIndex((r) => r.class === "Q" && r.name === name && r.language === language);
  return { do: "set", row: at + 1, column, from: rows[at]![column]!, to: to ?? clean.find((r) => r.class === "Q" && r.name === name && r.language === language)![column]! };
};
const fix = (explanation: string, ...changes: unknown[]): Call => ({ name: "propose_fix", input: { explanation, changes } });
const MISTAKE = fix("Only scores of 0 to 5 lead to the question.", set("improve", "en", "relevance", clean.find((r) => r.name === "improve")!.relevance!.replace(' or recommend.NAOK == "6"', "")));
const FIXES = [
  fix("The condition of this question included a score of 7. I removed it.", set("improve", "en", "relevance")),
  fix("The question was not marked as required. It is now.", set("app", "en", "mandatory")),
  fix("The answers were in reverse order. I put the worst first.", { do: "order_answers", question: "service", names: scale("service").map((o) => o.id) }),
  fix("The French text spoke of offers. It now speaks of the customer’s answers.", set("contact", "fr", "text")),
];

const lastPage = (params: Params) => Number([...JSON.stringify(params.messages.at(-1)).matchAll(/Page (\d+)/g)].at(-1)?.[1]);
const finish: Call = { name: "finish", input: { summary: "Simulated visit." } };
type Turn = Call[] | ((params: Params) => Call[]);
const TURNS: Record<"clean" | "bugs" | "fix", Turn[]> = {
  clean: [[{ name: "open_survey", input: { language: "en" } }], [finish], [finish], [finish]],
  bugs: [
    ...REPORTS.flatMap(({ requirement, title, test }): Turn[] => [
      [{ name: "open_survey", input: { language: test.lang } }, { name: "play", input: { steps: test.steps } }],
      (params) => [{ name: "report_bug", input: { page: lastPage(params), requirement, title, expectation: test.expectation, replaces: null } }],
    ]),
    [finish],
    [finish],
    [finish],
  ],
  fix: FIXES.map((f) => [f]),
};

/** `mistake` puts a wrong correction first: it makes the test pass and breaks another rule, so it must be sent back. */
export function modelFor(part: keyof typeof TURNS, mistake = false): Model {
  const turns = part === "fix" && mistake ? [[MISTAKE], ...TURNS.fix] : TURNS[part];
  let at = 0;
  return {
    name: "simulated",
    effort: "medium",
    call(params) {
      const turn = turns[at++];
      if (!turn) throw new Error("The script is over.");
      const calls = typeof turn === "function" ? turn(params) : turn;
      return Promise.resolve({ stop_reason: "tool_use", content: calls.map((c, i) => ({ type: "tool_use", id: `call_${at}_${i}`, ...c })) as Reply["content"], usage: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, usd: 0, served_by: "simulated", latency_ms: 0 });
    },
  };
}
