// A bug report is a test: a language, the steps from the first page, and an expectation. Code runs it in a fresh
// browser session. The bug is real when the expectation is not met there too.

import { escaped, plain, wholeWords, type OpenSurvey, type Step, type Used, type View } from "../browser/view.ts";
import { check, type Expectation } from "./expectation.ts";
import type { Lang } from "../survey/types.ts";

export interface BugTest {
  lang: Lang;
  steps: Step[];
  expectation: Expectation;
}

export type TestResult =
  /** The expectation is not met: the bug is there. */
  | { outcome: "fails"; found: string; page: View; used: Used[] }
  /** The expectation is met: no bug. */
  | { outcome: "passes"; found: string; page: View; used: Used[] }
  /** A step could not be done, so the test says nothing. */
  | { outcome: "cannot_run"; step: number; error: string };

export async function runTest(open: OpenSurvey, test: BugTest): Promise<TestResult> {
  const session = await open(test.lang);
  try {
    const used: Used[] = [];
    for (const [i, step] of test.steps.entries()) {
      const done = await session.perform(step);
      if (!done.ok) return { outcome: "cannot_run", step: i + 1, error: done.error };
      used.push({ role: done.role, name: done.name });
    }
    const page = await session.read();
    const { met, found } = check(test.expectation, page);
    return { outcome: met ? "passes" : "fails", found, page, used };
  } finally {
    await session.close();
  }
}

const q = (text: string) => JSON.stringify(text);

/** A pattern that accepts what this project's own check accepts: any spaces, any style of apostrophe or quotation mark. */
const loose = (pattern: string) => pattern.replaceAll(" ", "\\s+").replaceAll("'", "['‘’]").replaceAll('"', '["“”«»]').replaceAll("/", "\\/").replaceAll("\\\\/", "\\/");
const contains = (text: string) => `/${loose(wholeWords(plain(text)))}/iu`;
const exact = (text: string) => `/^\\s*${loose(escaped(plain(text)))}\\s*$/iu`;
const exactly = (texts: string[]) => `[${texts.map(exact).join(", ")}]`;

function expectationCode(expectation: Expectation): string[] {
  switch (expectation.page_should) {
    case "show":
      return [`await expect(page.getByText(${contains(expectation.text)})).not.toHaveCount(0);`];
    case "not_show":
      return [`await expect(page.getByText(${contains(expectation.text)})).toHaveCount(0);`];
    case "offer":
      return [`const answers = page.locator("label:has(input), select option:not([value=''])");`, `await expect(answers).toHaveText(${exactly(expectation.answers)});`];
    case "have_selected":
      return [
        `const selected = page.locator("label:has(input:checked), select option:checked:not([value=''])");`,
        `await expect(selected).toHaveCount(${expectation.answers.length});`,
        // In any order, as in this project's own check.
        ...expectation.answers.map((answer) => `await expect(selected.filter({ hasText: ${exact(answer)} })).toHaveCount(1);`),
      ];
    case "hold_text":
      return [`expect((await page.getByRole("textbox").inputValue()).length).toBe(${expectation.length});`];
    case "show_progress_of_at_least":
      return [`const shown = Number(/(\\d+)\\s*%/.exec(await page.locator("body").innerText())?.[1]);`, `expect(shown).toBeGreaterThanOrEqual(${expectation.percent});`];
  }
}

/** The same test as a Playwright file, ready to join a test suite. `address` is the survey's own address. */
export function playwrightCode(title: string, test: BugTest, used: Used[], address: string): string {
  const steps = test.steps.map((step, i) => {
    if (step.do === "write") return `await page.getByRole("textbox").fill(${q(step.text)});`;
    const { role, name } = used[i]!;
    if (role === "menu") return `await page.getByRole("combobox").selectOption({ label: ${q(name)} });`;
    // By its label: a bug can turn a checkbox into a radio button, and the test must still run once it is repaired.
    if (role !== "button") return `await page.getByLabel(${q(name)}, { exact: true }).click();`;
    return `await page.getByRole("${role}", { name: ${q(name)}, exact: true }).click();`;
  });
  const lines = [`await page.goto(${q(address)});`, ...steps, ...expectationCode(test.expectation)];
  return `import { expect, test } from "@playwright/test";\n\ntest(${q(title)}, async ({ page }) => {\n${lines.map((l) => `  ${l}`).join("\n")}\n});\n`;
}
