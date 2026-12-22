// The Playwright file written for a bug is run by the real Playwright, against the survey with the bug and the clean one.

import { execFile } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { expect, test } from "vitest";
import { playwrightCode, runTest } from "../src/tester/bug-test.ts";
import { BUGS } from "../src/survey/scenarios.ts";
import { REFERENCE } from "./reference.ts";
import { useSurvey } from "./browser.ts";

const survey = useSurvey();

test("every exported test fails on the survey with the bug and passes on the clean one", async () => {
  const dir = "out/exported";
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const server = createServer((_, response) => void response.setHeader("content-type", "text/html").end(survey.html));
  await new Promise<void>((ready) => void server.listen(0, "127.0.0.1", ready));
  const { port } = server.address() as { port: number };
  try {
    await Promise.all(
      BUGS.map(async ({ id }) => {
        const bugTest = REFERENCE[id]!;
        const result = await runTest(survey.site(id).open, bugTest);
        if (result.outcome === "cannot_run") throw new Error(result.error);
        for (const target of [id, "clean"]) {
          const address = `http://127.0.0.1:${port}/?s=${target}&lang=${bugTest.lang}`;
          writeFileSync(`${dir}/${id}.on-${target === id ? "bug" : "clean"}.spec.ts`, playwrightCode(`${id} on ${target === id ? "bug" : "clean"}`, bugTest, result.roles, address));
        }
      }),
    );
    writeFileSync(`${dir}/playwright.config.ts`, `export default { testDir: ".", reporter: "json", workers: 4, fullyParallel: true, expect: { timeout: 700 } };\n`);
    const output = await new Promise<string>((done) => execFile("npx", ["playwright", "test", "-c", `${dir}/playwright.config.ts`], { maxBuffer: 1e8 }, (_, stdout) => done(stdout)));
    const report = JSON.parse(output) as { suites: { specs: { title: string; ok: boolean }[] }[] };
    const outcomes = Object.fromEntries(report.suites.flatMap((s) => s.specs).map((s) => [s.title, s.ok]));
    expect(outcomes).toEqual(Object.fromEntries(BUGS.flatMap(({ id }) => [[`${id} on bug`, false], [`${id} on clean`, true]])));
  } finally {
    server.close();
  }
}, 90_000);
