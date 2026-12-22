// A bug report is a test: a language, the steps from the first page, and an expectation. Code runs it in a fresh
// browser. The bug is real when the expectation is not met there too.

import { wholeWords, type OpenSurvey, type Role, type Step, type View } from "../browser/view.ts";
import { check, type Expectation } from "./expectation.ts";
import type { Lang } from "../survey/types.ts";

export interface BugTest {
  lang: Lang;
  steps: Step[];
  expectation: Expectation;
}

export type TestResult =
  /** The expectation is not met: the bug is there. */
  | { outcome: "fails"; found: string; page: View; roles: Role[] }
  /** The expectation is met: no bug. */
  | { outcome: "passes"; found: string; page: View; roles: Role[] }
  /** A step could not be done, so the test says nothing. */
  | { outcome: "cannot_run"; step: number; error: string };

export async function runTest(open: OpenSurvey, test: BugTest): Promise<TestResult> {
  const session = await open(test.lang);
  try {
    const roles: Role[] = [];
    for (const [i, step] of test.steps.entries()) {
      const done = await session.perform(step);
      if (!done.ok) return { outcome: "cannot_run", step: i + 1, error: done.error };
      roles.push(done.role);
    }
    const page = await session.read();
    const { met, found } = check(test.expectation, page);
    return { outcome: met ? "passes" : "fails", found, page, roles };
  } finally {
    await session.close();
  }
}

const q = (text: string) => JSON.stringify(text);
const all = (texts: string[]) => `[${texts.map(q).join(", ")}]`;
const words = (text: string) => `/${wholeWords(text)}/iu`;

function expectationCode(expectation: Expectation): string[] {
  switch (expectation.page_should) {
    case "show":
      return [`await expect(page.getByText(${words(expectation.text)})).not.toHaveCount(0);`];
    case "not_show":
      return [`await expect(page.getByText(${words(expectation.text)})).toHaveCount(0);`];
    case "offer":
      return [
        `const answers = page.locator("label:has(input), select option:not([value=''])");`,
        `await expect(answers).toHaveText(${all(expectation.answers)});`,
      ];
    case "have_selected":
      return [
        `const selected = page.locator("label:has(input:checked), select option:checked:not([value=''])");`,
        expectation.answers.length ? `await expect(selected).toHaveText(${all(expectation.answers)});` : `await expect(selected).toHaveCount(0);`,
      ];
    case "hold_text":
      return [`expect((await page.getByRole("textbox").inputValue()).length).toBe(${expectation.length});`];
    case "show_progress_of_at_least":
      return [`const shown = Number(/(\\d+)\\s*%/.exec(await page.locator("body").innerText())?.[1]);`, `expect(shown).toBeGreaterThanOrEqual(${expectation.percent});`];
  }
}

/** The same test as a Playwright file, ready to join a test suite. `address` is the survey's own address. */
export function playwrightCode(title: string, test: BugTest, roles: Role[], address: string): string {
  const steps = test.steps.map((step, i) => {
    if (step.do === "write") return `await page.getByRole("textbox").fill(${q(step.text)});`;
    if (step.do === "press") return `await page.getByRole("button", { name: ${q(step.target)}, exact: true }).click();`;
    if (roles[i] === "menu") return `await page.getByRole("combobox").selectOption({ label: ${q(step.target)} });`;
    return `await page.getByRole("${roles[i] === "checkbox" ? "checkbox" : "radio"}", { name: ${q(step.target)}, exact: true }).click();`;
  });
  const lines = [`await page.goto(${q(address)});`, ...steps, ...expectationCode(test.expectation)];
  return `import { expect, test } from "@playwright/test";\n\ntest(${q(title)}, async ({ page }) => {\n${lines.map((l) => `  ${l}`).join("\n")}\n});\n`;
}
