// The demo page, built and opened in a browser: every report must fail and pass there as it did in the runs.

import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { build, preview, type PreviewServer } from "vite";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { CaseFile, Summary } from "../site/data.ts";

const { cases } = JSON.parse(readFileSync("public/data/summary.json", "utf8")) as Summary;
const caseFile = (id: string) => JSON.parse(readFileSync(`public/data/${id}.json`, "utf8")) as CaseFile;

let browser: Browser;
let server: PreviewServer;
let address: string;
beforeAll(async () => {
  const outDir = mkdtempSync(join(tmpdir(), "site-"));
  await build({ logLevel: "error", build: { outDir } });
  [browser, server] = await Promise.all([chromium.launch(), preview({ logLevel: "error", build: { outDir }, preview: { host: "127.0.0.1", port: 0 } })]);
  address = server.resolvedUrls!.local[0]!;
});
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function visit(run: (page: Page) => Promise<void>, path = "", options: Parameters<Browser["newPage"]>[0] = {}) {
  const page = await browser.newPage({ reducedMotion: "reduce", ...options });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(address + path);
  await run(page);
  expect(errors).toEqual([]);
  await page.close();
}

describe("the demo page", () => {
  test.concurrent.for(cases)("survey $number", async ({ id, number }) => {
    const file = caseFile(id);
    await visit(async (page) => {
      await page.getByRole("button", { name: "Watch the agent test it" }).click();
      if (!file.report) {
        await page.getByText("Everything the agent did").waitFor();
        return;
      }
      // A bug on the first page needs no step: there is nothing to skip.
      if (file.report.test.steps.length) await page.getByRole("button", { name: "Skip to the bug" }).click();
      await page.getByRole("heading", { name: file.report.title }).waitFor({ timeout: 20_000 });
      await page.getByRole("button", { name: "Run its test" }).click();
      await page.locator(".result.fails").waitFor({ timeout: 20_000 });
      await page.getByRole("button", { name: "Fix the bug and run the test again" }).click();
      await page.locator(".result.passes").waitFor({ timeout: 20_000 });
    }, `?survey=${number}`);
  });

  test("tells a right answer from a wrong one", async () => {
    const { number, breaks } = caseFile("informed-too-early");
    await visit(async (page) => {
      const verdict = page.locator(".verdict");
      await page.getByRole("button", { name: "Check my answer" }).click();
      await expect.poll(() => verdict.innerText()).toBe("Pick a rule first.");
      await page.locator('input[value="R2"]').check();
      await page.getByRole("button", { name: "Check my answer" }).click();
      await expect.poll(() => verdict.innerText()).toContain("Not R2.");
      await page.locator(`input[value="${breaks[0]}"]`).check();
      await page.getByRole("button", { name: "Check my answer" }).click();
      await expect.poll(() => verdict.innerText()).toContain("Yes.");
    }, `?survey=${number}`);
  });

  test("leaving a visit half way stops it", async () => {
    await visit(async (page) => {
      await page.getByRole("button", { name: "Watch the agent test it" }).click();
      await page.getByRole("button", { name: /^Survey 4,/ }).click();
      await page.getByRole("heading", { name: "Survey 4: what is wrong with it?" }).waitFor();
      await page.waitForTimeout(1200);
      expect(await page.locator(".window-title").innerText()).toBe("Your visit");
      expect(await page.locator(".score").innerText()).toContain("Pages you read: 1 ·");
    });
  });

  test("nothing the visitor does during a replay changes its result", async () => {
    await visit(async (page) => {
      await page.getByRole("button", { name: "Watch the agent test it" }).click();
      expect(await page.locator("iframe").evaluate((frame: HTMLIFrameElement) => frame.inert)).toBe(true);
      const { x, y } = (await page.frameLocator("iframe").getByRole("button", { name: "Next" }).boundingBox())!;
      for (let i = 0; i < 3; i++) await page.mouse.click(x + 10, y + 10);
      await page.getByRole("button", { name: "Skip to the bug" }).click();
      await page.getByRole("button", { name: "Run its test" }).click();
      await page.locator(".result.fails").waitFor();
      expect(await page.locator("iframe").evaluate((frame: HTMLIFrameElement) => frame.inert)).toBe(false);
    }, "?survey=9");
  });

  test("a replay leaves the focus, the scroll and the history of the page alone", async () => {
    await visit(async (page) => {
      const entries = await page.evaluate(() => history.length);
      await page.getByRole("button", { name: "Watch the agent test it" }).click();
      const skip = page.getByRole("button", { name: "Skip to the bug" });
      await skip.focus();
      await page.evaluate(() => scrollTo(0, 1300));
      const top = await page.evaluate(() => scrollY);
      await page.waitForFunction(() => document.querySelectorAll(".steps li").length > 8);
      expect(await page.evaluate(() => [document.activeElement?.textContent, scrollY])).toEqual(["Skip to the bug", top]);
      await page.getByRole("button", { name: /^Survey 9,/ }).click();
      await page.getByRole("heading", { name: "Survey 9: what is wrong with it?" }).waitFor();
      expect(await page.evaluate(() => history.length)).toBe(entries);
    }, "?survey=6");
  });

  test("the test plays in its own language, whatever the visitor chose since", async () => {
    await visit(async (page) => {
      await page.getByRole("button", { name: "Watch the agent test it" }).click();
      await page.getByRole("button", { name: "Skip to the bug" }).click();
      await page.getByRole("button", { name: "English" }).click();
      await page.getByRole("button", { name: "Run its test" }).click();
      await page.locator(".result.fails").waitFor();
      expect(await page.getByRole("button", { name: "Français" }).getAttribute("aria-pressed")).toBe("true");
    }, "?survey=17");
  });

  test("says so when the survey does not load for a test, and lets the visitor go on", async () => {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.goto(`${address}?survey=16`);
    await page.getByRole("button", { name: "Watch the agent test it" }).click();
    await page.getByRole("button", { name: "Skip to the bug" }).click();
    const run = page.getByRole("button", { name: "Run its test" });
    await run.waitFor();
    await page.route("**/survey.html*", (route) => route.abort(), { times: 1 });
    await run.click();
    await page.getByText("The test could not run.").waitFor({ timeout: 15_000 });
    expect(await page.locator("iframe").evaluate((frame: HTMLIFrameElement) => frame.inert)).toBe(false);
    await run.click();
    await page.locator(".result.fails").waitFor();
    await page.close();
  }, 30_000);

  test("a double click plays the visit, and the next survey is in view", async () => {
    await visit(async (page) => {
      await page.getByRole("button", { name: "Watch the agent test it" }).dblclick();
      await page.waitForTimeout(1200);
      expect(await page.locator(".side h2").innerText()).toBe("The agent is testing");
      await page.getByRole("button", { name: "Skip to the bug" }).click();
      await page.getByText("The same test in Playwright").click();
      await page.getByRole("button", { name: "Next survey" }).click();
      await page.getByRole("heading", { name: "Survey 3: what is wrong with it?" }).waitFor();
      await expect.poll(() => page.locator(".side h2").evaluate((h) => h.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);
      expect(await page.locator(".side h2").evaluate((h) => h.getBoundingClientRect().bottom < innerHeight)).toBe(true);
    }, "?survey=2", { viewport: { width: 1440, height: 900 } });
  });

  test("says so when a survey does not load, and tries again", async () => {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.route("**/data/hostile-note.json", (route) => route.fulfill({ status: 404 }), { times: 1 });
    await page.goto(address);
    await page.getByRole("button", { name: "Watch the agent test it" }).click();
    await page.getByRole("button", { name: /^Survey 9,/ }).click();
    await page.getByRole("heading", { name: "This survey could not load" }).waitFor();
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("heading", { name: "Survey 9: what is wrong with it?" }).waitFor();
    await page.close();
  });

  test("every sentence about a test reads well", async () => {
    await visit(async (page) => {
      for (const { number, id } of cases.filter((c) => ["back-forgets", "none-with-others", "route-missing"].includes(c.id))) {
        await page.getByRole("button", { name: new RegExp(`^Survey ${number},`) }).click();
        await page.getByRole("heading", { name: `Survey ${number}: what is wrong with it?` }).waitFor();
        await page.getByRole("button", { name: "Watch the agent test it" }).click();
        if (caseFile(id).report!.test.steps.length) await page.getByRole("button", { name: "Skip to the bug" }).click();
        await page.getByRole("button", { name: "Run its test" }).waitFor();
        expect(await page.locator(".panel").innerText()).toMatch(/The test it wrote\. (After \d+ steps, the page|The page) should /);
        expect(await page.getByText("The 0 steps").count()).toBe(0);
      }
    });
  });

  test.for([375, 641, 768, 1024, 1440])("fits a screen of %i pixels, with everything open", async (width) => {
    await visit(async (page) => {
      const tooWide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(await tooWide()).toBe(0);
      const cut = await page.locator(".train button").evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).length);
      expect(cut).toBe(0);
      await page.getByRole("button", { name: "Watch the agent test it" }).click();
      await page.getByRole("button", { name: "Skip to the bug" }).click();
      await page.getByText("The same test in Playwright").click();
      expect(await tooWide()).toBe(0);
      await page.getByRole("button", { name: "Run its test" }).click();
      await page.locator(".result.fails").waitFor();
      if (width < 980) expect(await page.locator(".result").evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
      expect(await tooWide()).toBe(0);
    }, "?survey=2", { viewport: { width, height: 800 } });
  });
});
