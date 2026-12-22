// What the agent has really tried, worked out from its moves and never from what it says. The goals come from the
// specification: each branch, both sides of each score limit, each kind of refusal, each question in French. What was not tried
// is said, not hidden. The 200-character limit of a comment is not in the list.

import { plain, texts, type Step, type View } from "../browser/view.ts";
import { isEmail } from "../survey/engine.ts";
import { CLEAN_SURVEY, SERVICES } from "../survey/survey.ts";
import type { Lang, Option } from "../survey/types.ts";
import type { Move, SeenPage } from "./walk.ts";

const words = (text: string) => new Set(plain(text).replaceAll("[route]", "").match(/[\p{L}\p{N}]+/gu) ?? []);
const questions = CLEAN_SURVEY.questions.map((q) => ({ id: q.id, words: { en: words(q.text.en), fr: words(q.text.fr) } }));
const thanks = { id: "thanks", words: { en: words(CLEAN_SURVEY.thanks.en), fr: words(CLEAN_SURVEY.thanks.fr) } };

/** The question on a page, found from its words: a slightly different text is still recognised. */
export function questionOn(view: View, lang: Lang): string | null {
  let best: { id: string; score: number } | null = null;
  for (const text of texts(view)) {
    const shown = words(text);
    for (const q of [...questions, thanks]) {
      const common = [...q.words[lang]].filter((w) => shown.has(w)).length;
      const score = common / Math.max(q.words[lang].size, shown.size);
      if (score > (best?.score ?? 0.5)) best = { id: q.id, score };
    }
  }
  return best?.id ?? null;
}

interface Fact {
  lang: Lang;
  from: string | null;
  to: string | null;
  /** Position of the chosen answers in the list of the specification. */
  chosen: string[];
  written: string;
  typed: string;
}

const order = (id: string | null) => (id === "thanks" ? Infinity : CLEAN_SURVEY.questions.findIndex((q) => q.id === id));

function factOf(move: Move): Fact {
  const from = questionOn(move.from, move.lang);
  const question = CLEAN_SURVEY.questions.find((q) => q.id === from);
  const options = question && "options" in question ? question.options : [];
  const chosen = move.selected.map((name) => options.find((o) => plain(o.label[move.lang]) === plain(name))?.id ?? "unknown");
  return { lang: move.lang, from, to: questionOn(move.to, move.lang), chosen, written: move.written, typed: move.typed };
}

export interface Goal {
  what: string;
  requirements: string[];
}

const isBack = (f: Fact) => f.to !== null && f.from !== null && order(f.to) < order(f.from);
const answered = (question: string, id: string) => (f: Fact) => f.from === question && !isBack(f) && f.chosen.includes(id);
const required = CLEAN_SURVEY.questions.filter((q) => q.required);

const some = (what: string, requirements: string[], test: (f: Fact) => boolean) => ({ what, requirements, done: (facts: Fact[]) => facts.some(test) });

/** The answers chosen on each page of a visit. */
const answersPerPage = (steps: Step[]) => {
  const pages: string[][] = [[]];
  for (const step of steps) {
    if (step.do === "press") pages.push([]);
    else if (step.do === "choose") pages.at(-1)!.push(plain(step.target));
  }
  return pages;
};
const labels = (options: Option[]) => ({ en: options.map((o) => plain(o.label.en)), fr: options.map((o) => plain(o.label.fr)) });
const NONE = labels(SERVICES.filter((o) => o.exclusive));
const USED = labels(SERVICES.filter((o) => !o.exclusive));

const GOALS: (Goal & { done: (facts: Fact[], pages: SeenPage[]) => boolean })[] = [
  some("a route other than the first one", ["R3"], (f) => f.from === "route" && f.chosen.some((id) => id !== "vienna")),
  ...["6", "7", "8", "9"].map((score) => some(`a score of ${score}`, [Number(score) < 7 ? "R5" : Number(score) < 9 ? "R7" : "R6"], answered("recommend", score))),
  some("the optional comment left empty", ["R5", "R16"], (f) => f.from === "fix_first" && !isBack(f) && f.written === ""),
  some("a comment of more than 100 characters, then Next", ["R5"], (f) => f.from === "fix_first" && f.typed.length > 100),
  ...[
    ["on_time", "an arrival on time"],
    ["under_1h", "an arrival less than 1 hour late"],
    ["over_1h", "an arrival 1 hour late or more"],
  ].map(([id, what]) => some(what!, ["R9"], answered("arrival", id!))),
  {
    what: "“None of these” selected after a service, or a service after it",
    requirements: ["R11"],
    done: (_, pages) => pages.some((p) => answersPerPage(p.steps).some((names) => names.some((n) => NONE[p.lang].includes(n)) && names.some((n) => USED[p.lang].includes(n)))),
  },
  ...SERVICES.filter((o) => !o.exclusive).map((o) => some(`the service “${o.label.en}” used`, ["R12", "R13"], answered("services", o.id))),
  some("no service used", ["R12"], (f) => f.from === "services" && !isBack(f) && f.chosen.length === 1 && f.chosen[0] === "none"),
  some("contact refused", ["R14"], answered("contact", "no")),
  some("contact accepted", ["R14"], answered("contact", "yes")),
  some("an invalid email address", ["R15"], (f) => f.from === "email" && f.written !== "" && !isEmail(f.written)),
  some("Back after an answer", ["R17"], isBack),
  { what: "the thank-you page", requirements: ["R3"], done: (facts) => facts.some((f) => f.to === "thanks") },
  ...required.map((q) => some(`no answer to “${q.text.en.replace("[route] ", "")}”`, ["R16"], (f) => f.from === q.id && !isBack(f) && f.chosen.length === 0 && f.written === "")),
  ...[...CLEAN_SURVEY.questions, { id: "thanks", text: { en: "the thank-you page", fr: "" } }].map((q) => ({
    what: `in French: “${q.text.en.replace("[route] ", "")}”`,
    requirements: ["R1", "R19"],
    done: (_: Fact[], pages: SeenPage[]) => pages.some((p) => p.lang === "fr" && questionOn(p.view, "fr") === q.id),
  })),
];

export function coverage(moves: Move[], pages: SeenPage[]): { done: Goal[]; missing: Goal[] } {
  const facts = moves.map(factOf);
  const done: Goal[] = [];
  const missing: Goal[] = [];
  for (const { what, requirements, done: isDone } of GOALS) (isDone(facts, pages) ? done : missing).push({ what, requirements });
  return { done, missing };
}
