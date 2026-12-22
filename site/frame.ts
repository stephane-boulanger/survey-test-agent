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
    frame.addEventListener(
      "load",
      () => {
        clearTimeout(timer);
        ready(frame.contentDocument!);
      },
      { once: true },
    );
    frame.src = address;
  });
}

/** Shows where the step acts before it acts. */
function point(element: HTMLElement) {
  const target = element.closest<HTMLElement>("label") ?? element;
  target.classList.add("pointed");
  target.scrollIntoView({ block: "nearest" });
  return () => target.classList.remove("pointed");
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
        if (step.do === "write") {
          (element as HTMLInputElement).value = step.text;
          element.dispatchEvent(new Event("input", { bubbles: true }));
        } else if (role === "menu") {
          (element as HTMLSelectElement).value = option!;
          element.dispatchEvent(new Event("change", { bubbles: true }));
        } else element.click();
        return { ok: true, role, name };
      },
    };
  };
}
