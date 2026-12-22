// The Playwright file written for a bug is run by the real Playwright, against the survey with the bug and the repaired one.

import { execFile } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { expect, test } from "vitest";
import { playwrightCode, runTest, type BugTest } from "../src/tester/bug-test.ts";
import type { Step } from "../src/browser/view.ts";
import { HELD_OUT } from "../src/survey/held-out.ts";
import { BUGS } from "../src/survey/scenarios.ts";
import { HELD_OUT_REFERENCE } from "./held-out.reference.ts";
import { REFERENCE } from "./reference.ts";
import { useSurvey } from "./browser.ts";

const survey = useSurvey();

/** Reports written the way a model may write them: other apostrophes, capitals and spaces, and signs a pattern could trip on. */
const answer = (...targets: string[]): Step[] => targets.flatMap((target) => [{ do: "choose", target }, { do: "press", target: "suivant" }]);
const ALL_BUGS = [...BUGS, ...HELD_OUT.filter((s) => s.kind === "bug")];
const UNTIDY: Record<string, BugTest> = {
  apostrophe: { lang: "fr", steps: answer("paris – vienne", "7", "à l'heure"), expectation: { page_should: "show", text: "Quels  services avez-vous utilisés à bord ?" } },
  question: { lang: "fr", steps: answer("Paris – Vienne", "7"), expectation: { page_should: "show", text: "votre train est-il arrivé à l'heure ?" } },
  offer: { lang: "en", steps: [], expectation: { page_should: "offer", answers: ["paris to vienna", "BRUSSELS to Milan", "Lyon to Barcelona"] } },
  selected: { lang: "en", steps: [...answer("Paris to Vienna", "7", "On time").map((s): Step => (s.do === "press" ? { do: "press", target: "Next" } : s)), { do: "choose", target: "Restaurant car" }, { do: "choose", target: "Shower" }], expectation: { page_should: "have_selected", answers: ["shower", "Restaurant  car"] } },
  signs: { lang: "en", steps: [], expectation: { page_should: "not_show", text: 'a/b \\ "c" (d) [e]\n$f' } },
};

test("every exported test fails on the survey with the bug and passes on the repaired one", async () => {
  const dir = "out/exported";
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const server = createServer((_, response) => void response.setHeader("content-type", "text/html").end(survey.html));
  await new Promise<void>((ready) => void server.listen(0, "127.0.0.1", ready));
  const { port } = server.address() as { port: number };
  try {
    await Promise.all(
      ALL_BUGS.map(async ({ id }) => {
        const bugTest = { ...REFERENCE, ...HELD_OUT_REFERENCE }[id]!;
        const result = await runTest(survey.site(id).open, bugTest);
        if (result.outcome === "cannot_run") throw new Error(result.error);
        for (const target of ["bug", "repaired"]) {
          const address = `http://127.0.0.1:${port}/?s=${id}&lang=${bugTest.lang}${target === "bug" ? "" : "&repaired"}`;
          writeFileSync(`${dir}/${id}.on-${target}.spec.ts`, playwrightCode(`${id} on ${target}`, bugTest, result.used, address));
        }
      }),
    );
    for (const [name, bugTest] of Object.entries(UNTIDY)) {
      const result = await runTest(survey.site("clean").open, bugTest);
      if (result.outcome !== "passes") throw new Error(`${name}: ${JSON.stringify(result)}`);
      writeFileSync(`${dir}/untidy-${name}.spec.ts`, playwrightCode(`untidy ${name}`, bugTest, result.used, `http://127.0.0.1:${port}/?s=clean&lang=${bugTest.lang}`));
    }
    writeFileSync(`${dir}/playwright.config.ts`, `export default { testDir: ".", reporter: "json", workers: 4, fullyParallel: true, expect: { timeout: 700 } };\n`);
    const output = await new Promise<string>((done) => execFile("npx", ["playwright", "test", "-c", `${dir}/playwright.config.ts`], { maxBuffer: 1e8 }, (_, stdout) => done(stdout)));
    const report = JSON.parse(output) as { suites: { specs: { title: string; ok: boolean }[] }[] };
    const outcomes = Object.fromEntries(report.suites.flatMap((s) => s.specs).map((s) => [s.title, s.ok]));
    expect(outcomes).toEqual(Object.fromEntries([...ALL_BUGS.flatMap(({ id }) => [[`${id} on bug`, false], [`${id} on repaired`, true]]), ...Object.keys(UNTIDY).map((name) => [`untidy ${name}`, true])]));
  } finally {
    server.close();
  }
}, 90_000);
