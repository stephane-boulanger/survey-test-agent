// Runs tests on a LimeSurvey survey, a few at a time.

import type { Browser } from "@playwright/test";
import { runTest, type BugTest, type TestResult } from "../src/tester/bug-test.ts";
import { limeSurvey } from "./limesurvey/browser.ts";

const AT_ONCE = 4;
/** A page that does not load says nothing about the survey: this computer is busy. The test starts again. */
const TRIES = 3;

export async function runAll(browser: Browser, sid: number, tests: BugTest[]): Promise<TestResult[]> {
  const results: TestResult[] = new Array(tests.length);
  let at = 0;
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let i = at++; i < tests.length; i = at++) {
        const site = limeSurvey(browser, sid);
        for (let tries = 1; ; tries++) {
          try {
            results[i] = await runTest(site.open, tests[i]!);
            break;
          } catch (error) {
            if (tries === TRIES || !(error instanceof Error) || error.name !== "TimeoutError") throw error;
          }
        }
        if (site.refused.length) throw new Error(`The page called another address: ${site.refused.join(", ")}`);
      }
    }),
  );
  return results;
}
