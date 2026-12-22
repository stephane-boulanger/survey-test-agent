// The agent's visits to the survey. Every page it saw has a number, and the steps that led there are kept, so a bug
// seen on page 12 can be replayed from the first page.

import { describe, selected, written, type OpenSurvey, type Session, type Step, type View } from "../browser/view.ts";
import type { Lang } from "../survey/types.ts";

export interface SeenPage {
  number: number;
  lang: Lang;
  view: View;
  /** Every step since this visit opened the survey. */
  steps: Step[];
  /** What was selected or written when the button that led here was pressed. */
  arrivedWith?: string;
}

/** One press of a button: what was answered before it, and the page it led to. */
export interface Move {
  lang: Lang;
  pressed: string;
  from: View;
  selected: string[];
  written: string;
  /** The text given to the field on that page, which the page may have cut. */
  typed: string;
  to: View;
}

export class Walks {
  readonly pages: SeenPage[] = [];
  readonly moves: Move[] = [];
  stepCount = 0;
  private readonly openSurvey: OpenSurvey;
  private session: Session | null = null;
  private lang: Lang = "en";
  private steps: Step[] = [];

  constructor(openSurvey: OpenSurvey) {
    this.openSurvey = openSurvey;
  }

  private async see(arrivedWith?: string): Promise<SeenPage> {
    const page = { number: this.pages.length + 1, lang: this.lang, view: await this.session!.read(), steps: [...this.steps], ...(arrivedWith ? { arrivedWith } : {}) };
    this.pages.push(page);
    return page;
  }

  async open(lang: Lang): Promise<SeenPage> {
    await this.close();
    this.session = await this.openSurvey(lang);
    this.lang = lang;
    this.steps = [];
    return this.see();
  }

  /** Performs the steps in order and returns each page reached. Stops at the first step the page refuses. */
  async play(steps: Step[]): Promise<{ pages: SeenPage[]; error?: string }> {
    if (!this.session) return { pages: [], error: "No survey is open. Open one first." };
    const pages: SeenPage[] = [];
    let seen = true;
    for (const [i, step] of steps.entries()) {
      const from = step.do === "press" ? await this.session.read() : null;
      const done = await this.session.perform(step);
      if (!done.ok) {
        pages.push(await this.see());
        return { pages, error: `Step ${i + 1} was not done, nor any step after it. ${done.error}` };
      }
      this.stepCount++;
      this.steps.push(step);
      seen = false;
      if (step.do === "press" && from) {
        const page = await this.see(answersOn(from, done.name));
        pages.push(page);
        const typed = this.steps.slice(this.steps.slice(0, -1).findLastIndex((s) => s.do === "press") + 1).findLast((s) => s.do === "write")?.text ?? "";
        this.moves.push({ lang: this.lang, pressed: step.target, from, selected: selected(from), written: written(from), typed, to: page.view });
        seen = true;
      }
    }
    if (!seen) pages.push(await this.see());
    return { pages };
  }

  async close() {
    await this.session?.close();
    this.session = null;
  }
}

/** The answers on a page when its button was pressed. Without this line, a fault that shows only then would go unseen. */
function answersOn(view: View, button: string): string {
  const text = written(view);
  const answers = selected(view).length ? selected(view).join(", ") : text ? `a text of ${text.length} characters, "${text}"` : "no answer";
  return `after <${button}> with ${answers}`;
}

/** Where a test that leads to this page ends, in words. */
export function endOf(page: SeenPage): string {
  const last = page.steps.at(-1);
  if (!last) return "on the first page, before any answer.";
  if (last.do === "press") return `on page ${page.number}, ${page.arrivedWith}, before any answer there.`;
  return `on page ${page.number}, after ${last.do === "write" ? `a text of ${last.text.length} characters was written` : `${last.target} was chosen`}, before any button.`;
}

export const pageText = (page: SeenPage) => `Page ${page.number} (${page.lang === "en" ? "English" : "French"}${page.arrivedWith ? `, ${page.arrivedWith}` : ""})\n${describe(page.view)}`;
