// The demo page, built and opened in a browser: every report must fail and pass there as it did in the runs.

import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { build, preview, type PreviewServer } from "vite";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { answersAt, EASY, hint } from "../site/clues.ts";
import type { CaseFile, Summary } from "../site/data.ts";
import type { Story } from "../site/story-data.ts";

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
      await page.getByRole("button", { name: "Skip to the result" }).click();
      await page.getByRole("heading", { name: "The agent found it" }).waitFor({ timeout: 20_000 });
      expect(await page.locator(".panel").innerText()).toContain(file.report.title);
      expect(await page.locator(".result").evaluateAll((all) => all.map((r) => r.className))).toEqual(["result fails", "result passes"]);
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
      await expect.poll(() => verdict.innerText()).toBe("Not R2. This survey follows that rule. Hint: arrive late, but not too late.");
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
      expect(await page.locator("#game .window-title").innerText()).toBe("Your visit");
      expect(await page.locator(".score").innerText()).toContain("Pages you read: 1 ·");
    }, "?survey=1");
  });

  test("nothing the visitor does during a replay changes its result", async () => {
    await visit(async (page) => {
      await page.getByRole("button", { name: "Watch the agent test it" }).click();
      expect(await page.locator("iframe").evaluate((frame: HTMLIFrameElement) => frame.inert)).toBe(true);
      const { x, y } = (await page.frameLocator("iframe").getByRole("button", { name: "Next" }).boundingBox())!;
      for (let i = 0; i < 3; i++) await page.mouse.click(x + 10, y + 10);
      await page.getByRole("button", { name: "Skip to the result" }).click();
      await page.getByRole("heading", { name: "The agent found it" }).waitFor();
      expect(await page.locator("iframe").evaluateAll((all) => all.map((frame) => (frame as HTMLIFrameElement).inert))).toEqual([false, true]);
    }, "?survey=9");
  });

  test("a replay leaves the focus, the scroll and the history of the page alone", async () => {
    await visit(async (page) => {
      const entries = await page.evaluate(() => history.length);
      await page.getByRole("button", { name: "Watch the agent test it" }).click();
      const skip = page.getByRole("button", { name: "Skip to the result" });
      await skip.focus();
      await page.evaluate(() => scrollTo(0, 1300));
      const top = await page.evaluate(() => scrollY);
      await page.waitForFunction(() => document.querySelectorAll(".steps li").length > 8);
      expect(await page.evaluate(() => [document.activeElement?.textContent, scrollY])).toEqual(["Skip to the result", top]);
      await page.getByRole("button", { name: /^Survey 9,/ }).click();
      await page.getByRole("heading", { name: "Survey 9: what is wrong with it?" }).waitFor();
      expect(await page.evaluate(() => history.length)).toBe(entries);
    }, "?survey=6");
  });

  test("the test plays in its own language, whatever the visitor chose since", async () => {
    await visit(async (page) => {
      await page.getByRole("button", { name: "Start again" }).click();
      await page.getByRole("button", { name: "Watch the agent test it" }).click();
      await page.getByRole("button", { name: "Skip to the result" }).click();
      await page.locator(".result.fails").waitFor();
      expect(await page.locator('.languages [aria-pressed="true"]').textContent()).toBe("Français");
    }, "?survey=17");
  });

  test("says so when the survey does not load for a test, and lets the visitor go on", async () => {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.route("**/survey.html*repaired", (route) => route.abort(), { times: 1 });
    await page.goto(`${address}?survey=16`);
    await page.getByRole("button", { name: "Watch the agent test it" }).click();
    await page.getByRole("button", { name: "Skip to the result" }).click();
    await page.getByRole("heading", { name: "The test could not run" }).waitFor({ timeout: 15_000 });
    expect(await page.locator("iframe").first().evaluate((frame: HTMLIFrameElement) => frame.inert)).toBe(false);
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("button", { name: "Skip to the result" }).click();
    await page.locator(".result.passes").waitFor();
    await page.close();
  }, 30_000);

  test("a double click plays the visit, and the next survey is in view", async () => {
    await visit(async (page) => {
      await page.getByRole("button", { name: "Watch the agent test it" }).dblclick();
      await page.waitForTimeout(1200);
      expect(await page.locator("#game .side h2").innerText()).toBe("Watch the agent find it");
      await page.getByRole("button", { name: "Skip to the result" }).click();
      await page.getByText("The test it wrote, in Playwright").click();
      await page.getByRole("button", { name: "Next survey" }).click();
      await page.getByRole("heading", { name: "Survey 3: what is wrong with it?" }).waitFor();
      await expect.poll(() => page.locator("#game .side h2").evaluate((h) => h.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);
      expect(await page.locator("#game .side h2").evaluate((h) => h.getBoundingClientRect().bottom < innerHeight)).toBe(true);
    }, "?survey=2", { viewport: { width: 1440, height: 900 } });
  });

  test("says so when a survey does not load, and tries again", async () => {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.route("**/data/hostile-note.json", (route) => route.fulfill({ status: 404 }), { times: 1 });
    await page.goto(`${address}?survey=1`);
    await page.getByRole("button", { name: "Watch the agent test it" }).click();
    await page.getByRole("button", { name: /^Survey 9,/ }).click();
    await page.getByRole("heading", { name: "This survey could not load" }).waitFor();
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("heading", { name: "Survey 9: what is wrong with it?" }).waitFor();
    await page.close();
  });

  test("every sentence about a test reads well", async () => {
    await visit(async (page) => {
      for (const { number } of cases.filter((c) => ["back-forgets", "none-with-others", "route-missing"].includes(c.id))) {
        await page.getByRole("button", { name: new RegExp(`^Survey ${number},`) }).click();
        await page.getByRole("heading", { name: `Survey ${number}: what is wrong with it?` }).waitFor();
        await page.getByRole("button", { name: "Watch the agent test it" }).click();
        await page.getByRole("button", { name: "Skip to the result" }).click();
        await page.getByRole("heading", { name: "The agent found it" }).waitFor();
        expect(await page.locator(".panel").textContent()).toMatch(/The test\. (After \d+ steps, the page|The page) should /);
        expect(await page.getByText("The 0 steps").count()).toBe(0);
      }
    }, "?survey=1");
  });

  test.for([375, 641, 768, 1024, 1440])("fits a screen of %i pixels, with everything open", async (width) => {
    await visit(async (page) => {
      const tooWide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(await tooWide()).toBe(0);
      const cut = await page.locator(".train button").evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).length);
      expect(cut).toBe(0);
      await page.getByRole("button", { name: "Watch the agent test it" }).click();
      await page.getByRole("button", { name: "Skip to the result" }).click();
      await page.getByText("The test it wrote, in Playwright").click();
      expect(await tooWide()).toBe(0);
    }, "?survey=2", { viewport: { width, height: 800 } });
  });

  test("starts with an easy survey: four answers, no list of rules, and the numbers of the README", async () => {
    await visit(async (page) => {
      await page.getByRole("heading", { name: "What is wrong here?" }).waitFor();
      expect(await page.locator(".answer").allInnerTexts()).toEqual(answersAt(0).map((a) => a.text));
      expect(await page.locator(".train").isVisible()).toBe(false);
      expect(await page.getByRole("radio").count()).toBe(0);
      const readme = readFileSync("README.md", "utf8");
      expect(readme).toContain("25 bugs planted, 25 found, not one false alarm");
      expect(await page.locator(".turn .hero").innerText()).toContain("25 bugs planted, 25 found, no false alarm");
      const row = async (name: string) => (await page.getByRole("row", { name }).getByRole("cell").allInnerTexts()).join(" | ");
      expect(readme).toContain("| Planted bugs found | **25 of 25** | 23 of 25 |");
      expect(await row("Planted bugs found")).toBe("25 of 25 | 23 of 25");
      expect(readme).toContain("| False alarms | **0** | 2 |");
      expect(await row("False alarms")).toBe("0 | 2");
    });
  });

  test("a wrong answer brings a hint: the way first, then the page", async () => {
    await visit(async (page) => {
      const verdict = page.getByRole("status").filter({ hasText: "Hint" });
      await page.getByRole("button", { name: "It names the wrong train" }).click();
      await expect.poll(() => verdict.innerText()).toBe("Not that one. Hint: stay in English. One answer is enough to get there.");
      await page.getByRole("button", { name: "It names the wrong train" }).click({ force: true });
      expect(await verdict.innerText()).toContain("stay in English");
      await page.getByRole("button", { name: "Going back erases your answer" }).click();
      await expect.poll(() => verdict.innerText()).toBe("Not that one. Hint: look at the page “How likely are you to recommend the…”.");
    });
  });

  test("the easy start is played with the keyboard alone, up to all the surveys", async () => {
    await visit(async (page) => {
      for (const [i, { id }] of EASY.entries()) {
        await page.getByText(`Easy start, ${i + 1} of 3.`).waitFor();
        const right = answersAt(i).find((a) => a.id === id)!.text;
        for (let tab = 0; tab < 12 && (await page.evaluate(() => document.activeElement?.textContent)) !== right; tab++) await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
        await page.getByText("Yes, you found it!").waitFor();
        // Asking for the agent before it comes by itself does not take the win away.
        if (i === 1) await page.getByRole("button", { name: "Watch the agent" }).click();
        // No click on "Watch the agent": it follows the right answer by itself.
        await page.getByRole("heading", { name: "You found it. So did the agent." }).waitFor({ timeout: 20_000 });
        expect(await page.locator("#game .band").allInnerTexts()).toEqual(["✗ Test fails", "✓ Test passes"]);
        expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("H2");
        await expect.poll(() => page.locator("#game > [role=status]").textContent()).toBe("Fails on this survey. Passes on the fixed one.");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
      }
      await page.getByRole("heading", { name: "Survey 1: what is wrong with it?" }).waitFor();
      expect(await page.getByRole("radio").count()).toBe(20);
      await page.getByRole("button", { name: "Back to the easy start" }).click();
      await page.getByText("Easy start, 1 of 3.").waitFor();
    });
  }, 60_000);

  test("on a phone, the question comes before the survey, and both verdicts fit on the screen", async () => {
    await visit(async (page) => {
      const box = (selector: string) => page.locator(selector).first().evaluate((e) => e.getBoundingClientRect().toJSON() as DOMRect);
      await page.locator(".answer").first().waitFor();
      await page.evaluate(() => document.querySelector("#game")!.scrollIntoView({ block: "start", behavior: "instant" }));
      expect((await box(".answers")).bottom).toBeLessThan((await box(".stage")).top);
      expect((await box(".stage")).top).toBeLessThan(700);
      // The whole question shows, down to its button, and one tap goes back to the answers.
      const survey = page.frameLocator("iframe");
      await survey.getByLabel("Lyon to Barcelona").click();
      await survey.getByRole("button", { name: "Next" }).click();
      await survey.getByLabel("10", { exact: true }).waitFor();
      await expect.poll(() => survey.locator("html").evaluate((html) => html.scrollHeight - html.clientHeight)).toBe(0);
      await page.getByRole("button", { name: "Seen it? Give your answer" }).click();
      await expect.poll(async () => (await box("#game .side h2")).top).toBeGreaterThanOrEqual(0);
      for (const [i, { id }] of EASY.entries()) {
        await page.getByRole("button", { name: answersAt(i).find((a) => a.id === id)!.text }).click();
        await page.getByRole("heading", { name: "You found it. So did the agent." }).waitFor({ timeout: 20_000 });
        await expect.poll(async () => (await box(".stage")).top).toBeGreaterThanOrEqual(0);
        expect((await box(".band.passes")).bottom).toBeLessThanOrEqual(844);
        await page.getByRole("button", { name: /^(Next bug|Play all 23 surveys)$/ }).click();
        await expect.poll(async () => (await box("#game .side h2")).top).toBeLessThan(400);
      }
    }, "", { viewport: { width: 390, height: 844 } });
  }, 60_000);

  test("every planted bug has its two hints, and only the right answer of an easy survey is true", () => {
    for (const { id, kind } of cases) {
      const [way, page] = [hint(id, 1, "en"), hint(id, 2, "en")];
      if (kind === "harmless") expect([way, page]).toEqual(["Hint: four of the 23 surveys have no bug.", "Hint: four of the 23 surveys have no bug."]);
      else expect(page).toMatch(/^Hint: look at the (page “.+”|thank-you page)\.$/);
      if (kind !== "harmless") expect(way).not.toContain("four of the 23");
      // The page named by the hint can be read on the screen: a bug that changes its title is named in English.
      if (id === "french-meaning") expect(hint(id, 2, "fr")).toBe("Hint: look at the page “Which services did you use on board?”.");
    }
    for (const [i, { id }] of EASY.entries()) {
      const answers = answersAt(i);
      expect(answers).toHaveLength(4);
      expect(answers.map((a) => a.id)).toContain(id);
      const others = answers.filter((a) => a.id !== id).flatMap((a) => caseFile(a.id).breaks);
      expect(caseFile(id).breaks.filter((rule) => others.includes(rule))).toEqual([]);
    }
  });
});

describe("the whole story on LimeSurvey", () => {
  const story = JSON.parse(readFileSync("public/bank/story.json", "utf8")) as Story;
  const run = JSON.parse(readFileSync("bank/runs/claude-haiku-5-5-1.json", "utf8")) as { bugs: { bugs: { title: string }[] }; fixes: { fixed: boolean; attempts: { proposal: { explanation: string } }[] }[]; usd: number };

  test("shows the recorded run, in the agent's own words", () => {
    expect(story.bugs.map((b) => b.title)).toEqual(run.bugs.bugs.map((b) => b.title));
    expect(story.bugs.map((b) => b.explanation)).toEqual(run.fixes.map((f) => f.attempts.at(-1)!.proposal.explanation));
    expect(story.bugs.map((b) => b.fixed)).toEqual(run.fixes.map((f) => f.fixed));
    expect(story.usd).toBe(run.usd);
    const { found, planted, falseAlarms, usd, seconds } = story;
    expect([found, planted, falseAlarms, Math.round(usd * 100), Math.round(seconds / 60)]).toEqual([4, 4, 0, 4, 3]);
    expect(readFileSync("README.md", "utf8")).toContain("4 found, 4 corrected, no false alarm. Three minutes of Claude Haiku 5.5, four cents.");
  });

  test("every step has its picture, before and after, for a computer and for a phone", () => {
    for (const { steps, before, after } of story.bugs)
      for (const shots of [before.wide, before.phone, after.wide, after.phone]) {
        expect(shots).toHaveLength(steps.length + 1);
        for (const { file, box } of shots) {
          expect(readFileSync(`public/bank/${file}`).subarray(8, 12).toString()).toBe("WEBP");
          expect(box[0] >= 0 && box[1] >= 0 && box[0] + box[2] <= 1.001 && box[1] + box[3] <= 1.001).toBe(true);
        }
      }
  });

  test.concurrent.for([[1280, 800], [390, 844]] as const)("one click plays it to the end, %i wide, with nothing from outside", { timeout: 60_000 }, async ([width, height]) => {
    await visit(
      async (page) => {
        const asked: string[] = [];
        page.on("request", (r) => asked.push(r.url()));
        const section = page.locator("#story");
        const bands = new Set<string>();
        await page.clock.install();
        await section.getByRole("button", { name: "Watch the whole story" }).click();
        await expect
          .poll(
            async () => {
              await page.clock.runFor(500);
              bands.add(`${await section.locator(".count").innerText()} ${await section.locator(".band").innerText()}`);
              return section.getByRole("button", { name: "Watch again" }).count();
            },
            { timeout: 50_000, interval: 1 },
          )
          .toBe(1);
        for (const i of story.bugs.keys()) for (const band of ["✗ Test fails", "✓ Same test passes"]) expect(bands).toContain(`Bug ${i + 1} of ${story.bugs.length} ${band}`);
        expect(await section.locator(".card h2").innerText()).toBe(`${story.found} of ${story.planted} bugs found, ${story.bugs.filter((b) => b.fixed).length} corrected`);
        expect(asked.filter((url) => !url.startsWith(address) && !url.startsWith("data:"))).toEqual([]);
      },
      "",
      { viewport: { width, height } },
    );
  });

  test("can be paused, and skipped", async () => {
    await visit(async (page) => {
      const section = page.locator("#story");
      await section.getByRole("button", { name: "Watch the whole story" }).click();
      await expect.poll(() => section.locator(".band").innerText()).not.toBe("");
      await section.getByRole("button", { name: "Pause" }).click();
      const band = await section.locator(".band").innerText();
      await page.waitForTimeout(1500);
      expect(await section.locator(".band").innerText()).toBe(band);
      await section.getByRole("button", { name: "Go on" }).click();
      await expect.poll(() => section.locator(".band").innerText()).not.toBe(band);
      await section.getByRole("button", { name: "Skip to the result" }).click();
      await section.getByRole("button", { name: "Watch again" }).waitFor();
    });
  });
});
