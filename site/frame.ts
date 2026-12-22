// The survey in a frame of this page, driven by the same reader and the same steps as in Playwright. The agent's visit
// and its bug tests are really played here: nothing on screen is a video.

import { pageReader } from "../src/browser/reader.ts";
import type { OpenSurvey, Step } from "../src/browser/view.ts";
import type { Lang } from "../src/survey/types.ts";

export interface Pace {
  /** Milliseconds between two steps. Zero plays them at once. */
  delay: number;
  onStep?: (step: Step, index: number) => void;
  /** Stops the visit at the next step when it returns true. */
  stopped?: () => boolean;
}

export const surveyAddress = (scenario: string, lang: Lang, repaired = false) => `survey.html?s=${encodeURIComponent(scenario)}&lang=${lang}${repaired ? "&repaired" : ""}`;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function load(frame: HTMLIFrameElement, address: string): Promise<Document> {
  return new Promise((ready, failed) => {
    const timer = setTimeout(() => failed(new Error("The survey did not load.")), 10_000);
    const loaded = () => {
      const doc = frame.contentDocument;
      // Some browsers announce the empty page of a new frame first.
      if (doc?.URL === "about:blank") return;
      frame.removeEventListener("load", loaded);
      clearTimeout(timer);
      // The browser shows its own error page in the frame, and keeps it closed to this one.
      if (doc) ready(doc);
      else failed(new Error("The survey did not load."));
    };
    frame.addEventListener("load", loaded);
    // Replaced, not added to the history: the browser's Back button must leave this page, not change the survey under it.
    frame.contentWindow!.location.replace(new URL(address, document.baseURI).href);
  });
}

/** Shows where the step acts before it acts. Only the survey scrolls: the visitor may be reading further down the page. */
function point(element: HTMLElement) {
  const target = element.closest<HTMLElement>("label") ?? element;
  const view = target.ownerDocument.defaultView!;
  const box = target.getBoundingClientRect();
  target.classList.add("pointed");
  if (box.top < 0 || box.bottom > view.innerHeight) view.scrollBy(0, box.top - view.innerHeight / 3);
  return () => target.classList.remove("pointed");
}

/** The survey gives the focus to each new question. While it is played by code, the focus stays where the visitor left it. */
function keepingFocus(doc: Document, act: () => void) {
  const { prototype } = (doc.defaultView as Window & typeof globalThis).HTMLElement;
  const focus = Object.getOwnPropertyDescriptor(prototype, "focus")!;
  Object.defineProperty(prototype, "focus", { ...focus, value: () => {} });
  try {
    act();
  } finally {
    Object.defineProperty(prototype, "focus", focus);
  }
}

export class Stopped extends Error {}

export function frameSurvey(frame: HTMLIFrameElement, scenario: string, repaired: boolean, pace: Pace): OpenSurvey {
  return async (lang) => {
    const doc = await load(frame, surveyAddress(scenario, lang, repaired));
    const reader = pageReader(doc);
    let index = 0;
    return {
      read: async () => reader.read(),
      close: async () => {},
      async perform(step) {
        if (pace.stopped?.()) throw new Stopped();
        pace.onStep?.(step, index++);
        const found = reader.find(step);
        if ("error" in found) return { ok: false, error: found.error };
        const { element, role, name, option } = found;
        if (pace.delay) {
          const leave = point(element);
          await wait(pace.delay);
          leave();
          if (pace.stopped?.()) throw new Stopped();
        }
        keepingFocus(doc, () => {
          if (step.do === "write") {
            (element as HTMLInputElement).value = step.text;
            element.dispatchEvent(new Event("input", { bubbles: true }));
          } else if (role === "menu") {
            (element as HTMLSelectElement).value = option!;
            element.dispatchEvent(new Event("change", { bubbles: true }));
          } else element.click();
        });
        return { ok: true, role, name };
      },
    };
  };
}
