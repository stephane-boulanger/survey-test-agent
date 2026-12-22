import { describe, expect, test } from "vitest";
import { grade } from "../src/evals/score.ts";
import { LIMITS, testSurvey } from "../src/tester/agent.ts";
import { scenarioById } from "../src/survey/scenarios.ts";
import { lastResults, scripted, type Call } from "./fake-model.ts";
import { REFERENCE } from "./reference.ts";
import { surveySite } from "../src/browser/playwright.ts";
import { useSurvey } from "./browser.ts";

const survey = useSurvey();
const open = (language = "en"): Call => ({ name: "open_survey", input: { language } });
const play = (steps: unknown[]): Call => ({ name: "play", input: { steps } });
const finish: Call = { name: "finish", input: { summary: "Done." } };
const report = (page: number, requirement: string, expectation: unknown, title = "A bug"): Call => ({ name: "report_bug", input: { page, requirement, title, expectation } });

const plantedRun = (id: string) => {
  const { lang, steps, expectation } = REFERENCE[id]!;
  return scripted([
    [open(lang)],
    [play(steps)],
    (params) => {
      const pages = [...lastResults(params).matchAll(/^Page (\d+)/gm)];
      return [report(Number(pages.at(-1)?.[1] ?? 1), scenarioById(id).breaks[0]!, expectation)];
    },
  ]);
};

describe("a bug report", () => {
  test("is recorded when a fresh browser shows the same fault, and graded as the planted bug", async () => {
    const run = await testSurvey(survey.site("informed-too-early").open, plantedRun("informed-too-early"));
    expect(run.bugs).toHaveLength(1);
    expect(run.bugs[0]!.found).toContain("Did we keep you informed");
    expect(await grade(run, scenarioById("informed-too-early"), survey.site("clean").open)).toEqual({ caught: true, rightRequirement: true, falseAlarms: [], caughtBeforeReminder: true });
  });

  test("is dropped when the page meets the expectation", async () => {
    const run = await testSurvey(survey.site("clean").open, plantedRun("informed-too-early"));
    expect(run.bugs).toEqual([]);
    expect(run.dropped).toHaveLength(1);
    expect(run.dropped[0]!.answer).toContain("Not recorded");
  });

  test("that no requirement asks for is graded as a false alarm", async () => {
    const wrong = scripted([[open()], [report(1, "R2", { page_should: "show", text: "Berlin to Rome" })]]);
    const run = await testSurvey(survey.site("route-missing").open, wrong);
    expect(run.bugs).toHaveLength(1);
    expect(await grade(run, scenarioById("route-missing"), survey.site("clean").open)).toMatchObject({ caught: false, falseAlarms: ["R2: A bug"] });
  });

  test("is recorded once, needs a page that exists, and is limited in number", async () => {
    const good = report(1, "R2", REFERENCE["route-missing"]!.expectation);
    const model = scripted([
      [open()],
      [good, good, report(99, "R2", { page_should: "show", text: "x" })],
      Array.from({ length: LIMITS.reports }, (_, i) => report(1, "R2", { page_should: "not_show", text: `nothing ${i}` })),
    ]);
    const run = await testSurvey(survey.site("route-missing").open, model);
    expect(run.bugs).toHaveLength(1);
    expect(run.dropped).toHaveLength(LIMITS.reports - 1);
    expect(lastResults(model.seen[2]!)).toContain("already recorded");
    expect(lastResults(model.seen[2]!)).toContain("ERROR There is no page 99.");
    expect(lastResults(model.seen[3]!)).toContain("used all its reports");
  });
});

describe("the loop", () => {
  test("tells the model why a step was refused, and does nothing after it", async () => {
    const model = scripted([[open()], [play([{ do: "choose", target: "Paris to Rome" }, { do: "press", target: "Next" }])]]);
    await testSurvey(survey.site("clean").open, model);
    const answer = lastResults(model.seen[2]!);
    expect(answer).toContain("ERROR Page 2");
    expect(answer).toContain('No answer is named "Paris to Rome". Answers here: Paris to Vienna, Brussels to Milan, Lyon to Barcelona.');
  });

  test("sends a wrong input or an unknown tool back as an error", async () => {
    const model = scripted([[open()], [play([{ do: "submit" }]), { name: "go_to", input: { url: "https://example.com" } }, open("de")]]);
    const run = await testSurvey(survey.site("clean").open, model);
    expect(lastResults(model.seen[2]!).match(/ERROR /g)).toHaveLength(3);
    expect(run.ended).toBe("finished");
  });

  test("does not end while something has not been tried, then says what was not", async () => {
    const model = scripted([[open()], [finish], [finish], [finish]]);
    const run = await testSurvey(survey.site("clean").open, model);
    expect(run.events.filter((e) => e.type === "reminder")).toHaveLength(LIMITS.reminders);
    expect(lastResults(model.seen[2]!)).toContain("- a score of 6 (R5)");
    expect(run.ended).toBe("finished");
    expect(run.notTried.map((g) => g.what)).toContain("a score of 6");
  });

  test("stops at the limit of model calls, and on any stop that is not a tool call", async () => {
    const talks = await testSurvey(survey.site("clean").open, scripted(Array.from({ length: LIMITS.modelCalls + 5 }, () => "Let me think.")));
    expect(talks).toMatchObject({ ended: "stopped", modelCalls: LIMITS.modelCalls });
    const refuses = await testSurvey(survey.site("clean").open, scripted([[open()]], "refusal"));
    expect(refuses).toMatchObject({ ended: "stopped", modelCalls: 1, reason: 'the model stopped with "refusal"' });
    expect(refuses.pages).toEqual([]);
  });

  test("never lets the tested page reach another address", async () => {
    const html = survey.html.replace("</body>", () => `<img src="http://elsewhere.test/a.png"><script>fetch("http://survey.test/data").catch(() => {})</script></body>`);
    const site = surveySite(survey.browser, html, "clean");
    const session = await site.open("en");
    await session.read();
    await session.close();
    expect(site.refused.sort()).toEqual(["http://elsewhere.test/a.png", "http://survey.test/data"]);
  });
});
