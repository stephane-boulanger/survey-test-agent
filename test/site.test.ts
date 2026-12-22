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
      await page.getByRole("button", { name: "Watch the agent play" }).click();
      if (!file.report) {
        await page.getByText("Everything the agent did").waitFor();
        return;
      }
      // A bug on the first page needs no step: there is nothing to skip.
      if (file.report.test.steps.length) await page.getByRole("button", { name: "Skip to the bug" }).click();
      await page.getByRole("heading", { name: file.report.title }).waitFor({ timeout: 20_000 });
      await page.getByRole("button", { name: "Run its test" }).click();
      await page.locator(".result.fails").waitFor({ timeout: 20_000 });
      await page.getByRole("button", { name: "Repair the bug and run it again" }).click();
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
      await page.getByRole("button", { name: "Watch the agent play" }).click();
      await page.getByRole("button", { name: "Survey 4", exact: true }).click();
      await page.getByRole("heading", { name: "Survey 4: what is wrong with it?" }).waitFor();
      await page.waitForTimeout(1200);
      expect(await page.locator(".window-title").innerText()).toBe("Your visit");
      expect(await page.locator(".score").innerText()).toContain("You: 1 page ·");
    });
  });

  test("fits a phone", async () => {
    await visit(async (page) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    }, "", { viewport: { width: 375, height: 760 } });
  });
});
