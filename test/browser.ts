import { chromium, type Browser } from "@playwright/test";
import { afterAll, beforeAll } from "vitest";
import { bundleSurvey } from "../src/browser/bundle.ts";
import { surveySite } from "../src/browser/playwright.ts";

/** One browser and one build of the survey for a test file. */
export function useSurvey() {
  let browser: Browser;
  let html: string;
  beforeAll(async () => {
    [browser, html] = await Promise.all([chromium.launch(), bundleSurvey()]);
  }, 60_000);
  afterAll(() => browser.close());
  return {
    site: (scenarioId: string) => surveySite(browser, html, scenarioId),
    repaired: (scenarioId: string) => surveySite(browser, html, scenarioId, true),
    get browser() {
      return browser;
    },
    get html() {
      return html;
    },
  };
}
