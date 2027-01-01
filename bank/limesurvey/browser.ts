// A LimeSurvey survey in a real browser, behind the same interface as the first survey: a fresh browser context for
// each session, and no request to any other address than LimeSurvey on this computer.

import { chromium, type Browser, type ElementHandle, type Page } from "@playwright/test";
import { pageReader } from "../../src/browser/reader.ts";
import type { OpenSurvey, Role, View } from "../../src/browser/view.ts";
import { ORIGIN } from "./server.ts";

const READER = pageReader.toString();
const STEP_MS = 10_000;
const PAGE_MS = 60_000;

/** A browser that finds no other address than this computer. Blocking each request instead would turn its cache off, and the visits take twice as long. */
export const launch = () => chromium.launch({ args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] });

export interface LimeSurvey {
  open: OpenSurvey;
  /** Requests to another address than LimeSurvey. */
  refused: string[];
}

/** Sees the page before each step and after the last one, and sets its size. */
export interface Watch {
  width: number;
  height: number;
  onStep(page: Page, element?: ElementHandle<HTMLElement>): Promise<void>;
}

export function limeSurvey(browser: Browser, sid: number, watch?: Watch): LimeSurvey {
  const refused: string[] = [];
  const open: OpenSurvey = async (lang) => {
    const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-GB", viewport: { width: watch?.width ?? 900, height: watch?.height ?? 900 }, ...(watch ? { deviceScaleFactor: 2 } : {}), acceptDownloads: false, reducedMotion: "reduce" });
    context.on("request", (request) => {
      if (!request.url().startsWith(`${ORIGIN}/`) && !request.url().startsWith("data:")) refused.push(request.url());
    });
    const page = await context.newPage();
    page.setDefaultTimeout(STEP_MS);
    page.on("dialog", (dialog) => void dialog.dismiss());
    /** Waits until two readings in a row are the same: a message can open just after the page has loaded. */
    const settle = async () => {
      // Away from the page: LimeSurvey shows a help bubble over the question the mouse rests on.
      await page.mouse.move(0, 0);
      let before = "";
      for (let i = 0; i < 100; i++) {
        const now = JSON.stringify(await page.evaluate(`(${READER})().read()`));
        if (now === before) return;
        before = now;
        await page.waitForTimeout(80);
      }
      throw new Error("The page keeps changing.");
    };
    await page.goto(`${ORIGIN}/index.php/${sid}?newtest=Y&lang=${lang}`, { waitUntil: "load", timeout: PAGE_MS });
    await settle();
    return {
      read: async () => (await page.evaluate(`(${READER})().read()`)) as View,
      async close() {
        if (watch) await watch.onStep(page);
        await context.close();
      },
      async perform(step) {
        const found = await page.evaluateHandle(`(${READER})().find(${JSON.stringify(step)})`);
        const { error, role, name, option } = (await found.evaluate((f) => {
          const { error, role, name, option } = f as { error?: string; role?: string; name?: string; option?: string };
          return { error, role, name, option };
        })) as { error?: string; role?: Role; name?: string; option?: string };
        if (error || !role) return { ok: false, error: error ?? "Nothing to act on." };
        const element = (await found.getProperty("element")).asElement() as ElementHandle<HTMLElement>;
        if (watch) await watch.onStep(page, element);
        try {
          if (step.do === "write") await element.fill(step.text);
          else if (role === "menu") await element.selectOption(option!);
          else if (step.do === "press") {
            // LimeSurvey answers the buttons of its form with a new page: wait for it, or the old page would be read again.
            // The click itself waits for the server too, so it gets as long as a page.
            const sends = await element.evaluate((e) => (e as HTMLButtonElement).type === "submit");
            if (sends) await Promise.all([page.waitForEvent("load", { timeout: PAGE_MS }), element.click({ timeout: PAGE_MS })]);
            else await element.click();
          } else {
            // The click goes to a label: check that the control behind it really changed, or a locked answer would look chosen.
            const checked = () => element.evaluate((e) => ((e as HTMLLabelElement).control as HTMLInputElement | null ?? (e as HTMLElement as HTMLInputElement)).checked);
            const before = await checked();
            await element.click();
            if ((await checked()) !== (role === "radio" ? true : !before)) return { ok: false, error: `The page did not let a customer choose "${name}".` };
          }
          await settle();
        } catch (e) {
          return { ok: false, error: `The page did not let a customer do this: ${JSON.stringify(step)}. ${String(e).split("\n")[0]}` };
        }
        return { ok: true, role, name: name ?? "" };
      },
    };
  };
  return { open, refused };
}
