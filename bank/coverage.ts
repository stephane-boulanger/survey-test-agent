// What the agent has really tried on the bank survey, worked out from its moves as in src/tester/coverage.ts: each
// branch, both sides of each limit, each refusal, each question in French.

import { plain, texts, type Step, type View } from "../src/browser/view.ts";
import { isEmail } from "../src/survey/engine.ts";
import type { ChoiceQuestion, Lang } from "../src/survey/types.ts";
import type { Goal } from "../src/tester/coverage.ts";
import type { Move, SeenPage } from "../src/tester/walk.ts";
import { BANK_SURVEY } from "./survey.ts";

export type { Goal };
const words = (text: string) => new Set(plain(text).match(/[\p{L}\p{N}]+/gu) ?? []);
const { questions, thanks } = BANK_SURVEY;
const known = [...questions, { id: "thanks", text: thanks }].map((q) => ({ id: q.id, words: { en: words(q.text.en), fr: words(q.text.fr) } }));

/** The question on a page, found from its words: a slightly different text is still recognised. */
export function questionOn(view: View, lang: Lang): string | null {
  let best: { id: string; score: number } | null = null;
  for (const text of texts(view)) {
    const shown = words(text);
    for (const q of known) {
      const common = [...q.words[lang]].filter((w) => shown.has(w)).length;
      const score = common / Math.max(q.words[lang].size, shown.size);
      if (score > (best?.score ?? 0.5)) best = { id: q.id, score };
    }
  }
  return best?.id ?? null;
}

const order = (id: string) => known.findIndex((q) => q.id === id);
function factOf({ lang, from, to, selected, written, typed }: Move) {
  const at = questionOn(from, lang);
  const question = questions.find((q) => q.id === at);
  const options = question && "options" in question ? question.options : [];
  const next = questionOn(to, lang);
  return { from: at, back: at !== null && next !== null && order(next) < order(at), chosen: selected.map((name) => options.find((o) => plain(o.label[lang]) === plain(name))?.id ?? "unknown"), written, typed };
}
type Fact = ReturnType<typeof factOf>;

const some = (what: string, requirements: string[], test: (f: Fact) => boolean) => ({ what, requirements, done: (facts: Fact[]) => facts.some(test) });
const on = (id: string, test: (f: Fact) => boolean) => (f: Fact) => f.from === id && !f.back && test(f);
const answered = (question: string, id: string) => on(question, (f) => f.chosen.includes(id));

const PRODUCTS = (questions.find((q) => q.id === "products") as ChoiceQuestion).options;
const named = (lang: Lang, exclusive: boolean) => PRODUCTS.filter((o) => Boolean(o.exclusive) === exclusive).map((o) => plain(o.label[lang]));
/** The answers chosen on each page of a visit. */
const perPage = (steps: Step[]) => {
  const pages: string[][] = [[]];
  for (const step of steps) {
    if (step.do === "press") pages.push([]);
    else if (step.do === "choose") pages.at(-1)!.push(plain(step.target));
  }
  return pages;
};

const GOALS: (Goal & { done: (facts: Fact[], pages: SeenPage[]) => boolean })[] = [
  ...["6", "7", "8", "9"].map((score) => some(`a score of ${score}`, [Number(score) < 7 ? "R3" : Number(score) < 9 ? "R5" : "R4"], answered("recommend", score))),
  some("the optional comment left empty", ["R3", "R16"], on("improve", (f) => f.written === "")),
  some("a comment of more than 200 characters, then Next", ["R3"], (f) => f.from === "improve" && f.typed.length > 200),
  some("customer service contacted", ["R7"], answered("support", "yes")),
  some("customer service not contacted", ["R7"], answered("support", "no")),
  {
    what: "“None of these” selected after a product, or a product after it",
    requirements: ["R12"],
    done: (_, pages) => pages.some((p) => perPage(p.steps).some((names) => names.some((n) => named(p.lang, true).includes(n)) && names.some((n) => named(p.lang, false).includes(n)))),
  },
  some("a credit card", ["R13"], answered("products", "card")),
  some("a product, but no credit card", ["R13"], on("products", (f) => !f.chosen.includes("card") && !f.chosen.includes("none") && f.chosen.length > 0)),
  some("none of the products", ["R13"], answered("products", "none")),
  some("contact refused", ["R14"], answered("contact", "no")),
  some("contact accepted", ["R14"], answered("contact", "yes")),
  some("an invalid email address", ["R15"], on("email", (f) => f.written !== "" && !isEmail(f.written))),
  some("Back after an answer", ["R17"], (f) => f.back),
  ...questions.filter((q) => q.required).map((q) => some(`no answer to “${q.text.en}”`, ["R16"], on(q.id, (f) => f.chosen.length === 0 && f.written === ""))),
  ...[...questions, { id: "thanks", text: { en: "the thank-you page" } }].map((q) => ({
    what: `in French: “${q.text.en}”`,
    requirements: ["R1", "R19"],
    done: (_: Fact[], pages: SeenPage[]) => pages.some((p) => p.lang === "fr" && questionOn(p.view, "fr") === q.id),
  })),
];

export function coverage(moves: Move[], pages: SeenPage[]): { done: Goal[]; missing: Goal[] } {
  const facts = moves.map(factOf);
  const all = GOALS.map(({ what, requirements, done }) => ({ goal: { what, requirements }, isDone: done(facts, pages) }));
  return { done: all.filter((g) => g.isDone).map((g) => g.goal), missing: all.filter((g) => !g.isDone).map((g) => g.goal) };
}
