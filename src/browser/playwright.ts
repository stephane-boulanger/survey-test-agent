// The survey in a real browser. Every session gets a fresh browser context, and the survey is served from memory at one
// test address: a request to any other place is refused and counted.

import type { Browser, ElementHandle } from "@playwright/test";
import { pageReader } from "./reader.ts";
import type { OpenSurvey, Role, View } from "./view.ts";

const ORIGIN = "http://survey.test";
const READER = `(${pageReader.toString()})()`;
const TIMEOUT_MS = 3000;

export interface SurveySite {
  open: OpenSurvey;
  /** Requests the tested page made to another address. All were refused. */
  refused: string[];
}

export function surveySite(browser: Browser, html: string, scenarioId: string, repaired = false): SurveySite {
  const refused: string[] = [];
  const open: OpenSurvey = async (lang) => {
    const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-GB", viewport: { width: 900, height: 900 }, acceptDownloads: false });
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(`${ORIGIN}/`) && route.request().isNavigationRequest()) return route.fulfill({ contentType: "text/html", body: html });
      refused.push(url);
      return route.abort();
    });
    await context.routeWebSocket(/.*/, (socket) => {
      refused.push(socket.url());
      void socket.close();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(TIMEOUT_MS);
    page.on("dialog", (dialog) => void dialog.dismiss());
    await page.goto(`${ORIGIN}/?s=${encodeURIComponent(scenarioId)}&lang=${lang}${repaired ? "&repaired" : ""}`);
    return {
      read: () => page.evaluate(`${READER}.read()`) as Promise<View>,
      close: () => context.close(),
      async perform(step) {
        const found = await page.evaluateHandle(`${READER}.find(${JSON.stringify(step)})`);
        const { error, role, name, option } = (await found.evaluate((f) => {
          const { error, role, name, option } = f as { error?: string; role?: string; name?: string; option?: string };
          return { error, role, name, option };
        })) as { error?: string; role?: Role; name?: string; option?: string };
        if (error || !role) return { ok: false, error: error ?? "Nothing to act on." };
        const element = (await found.getProperty("element")).asElement() as ElementHandle<HTMLElement>;
        try {
          if (step.do === "write") await element.fill(step.text);
          else if (role === "menu") await element.selectOption(option!);
          else if (role === "radio" || role === "checkbox") {
            // The click can go to a label: check that the control really changed, or a locked answer would look chosen.
            const checked = () => element.evaluate((e) => ((e as HTMLLabelElement).control as HTMLInputElement | null ?? (e as HTMLElement as HTMLInputElement)).checked);
            const before = await checked();
            await element.click();
            if ((await checked()) !== (role === "radio" || !before)) return { ok: false, error: `The page did not let a passenger choose "${name}".` };
          } else await element.click();
        } catch {
          return { ok: false, error: `The page did not let a passenger do this: ${step.do} "${step.do === "write" ? step.text : step.target}".` };
        }
        return { ok: true, role, name: name ?? "" };
      },
    };
  };
  return { open, refused };
}
