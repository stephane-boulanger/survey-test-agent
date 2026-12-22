// The game: 23 surveys, most with one planted bug. The visitor looks for it, the agent's own visit is played, then its
// test is run on the survey and on the repaired one. Each part uses the real survey and the real code.

import { button, el } from "../src/dom.ts";
import type { Step } from "../src/browser/view.ts";
import { REQUIREMENTS } from "../src/survey/spec.ts";
import type { Lang } from "../src/survey/types.ts";
import { playwrightCode, runTest } from "../src/tester/bug-test.ts";
import { sentence, type Expectation } from "../src/tester/expectation.ts";
import { loadCase, type CaseFile, type CaseLine } from "./data.ts";
import { frameSurvey, load, Stopped, surveyAddress } from "./frame.ts";

const NOTHING = "none";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 980px)");
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
/** What the page should do, ready to follow "After 12 steps,". */
const should = (e: Expectation) => (e.page_should === "have_selected" ? `the page should show as selected: ${e.answers.join(", ") || "nothing"}.` : lowerFirst(sentence(e)));
/** A long visit plays faster, so that none lasts more than about ten seconds. */
const pause = (steps: number, longest: number, total: number) => Math.min(longest, Math.round(total / Math.max(steps, 1)));
const short = (text: string) => (text.length > 40 ? `${text.slice(0, 40)}…` : text);
const say = (step: Step) => (step.do === "write" ? `Wrote “${short(step.text)}”` : step.do === "press" ? `Pressed ${step.target}` : `Chose ${step.target}`);

export function game(cases: CaseLine[]) {
  const frame = el("iframe", { title: "The survey under test", class: "survey" });
  const panel = el("div", { class: "panel" });
  const live = el("p", { class: "visually-hidden", role: "status" });
  const windowTitle = el("p", { class: "window-title" });
  const languages = el("div", { class: "languages", role: "group", "aria-label": "Language of the survey" });
  const heading = el("h2", { tabindex: "-1" });
  const windows = new Map(cases.map((c) => [c.id, button(String(c.number), c.status === "found" || c.status === "quiet" ? "lit" : "dark", () => void open(c.id), { "aria-label": `Survey ${c.number}, the agent was ${c.status === "found" || c.status === "quiet" ? "right" : "wrong"}` })]));
  const train = el(
    "div",
    { class: "train", role: "group", "aria-label": "Choose a survey" },
    ...[0, 8, 16].map((from) => el("div", { class: "coach" }, ...cases.slice(from, from + 8).map((c) => windows.get(c.id)!))),
  );

  let file: CaseFile;
  let lang: Lang = "en";
  let looked = 0;
  /** Each new action takes the next number, so whatever was still playing knows it must stop. */
  let turn = 0;

  const score = el("p", { class: "score" });
  const showScore = () => score.replaceChildren(el("b", {}, "Pages you read: "), String(looked), el("span", {}, " · "), el("b", {}, "Pages the agent read: "), String(file.pages));

  /** While the agent or its test plays, the survey takes no click: one from the visitor would change the result. */
  function drawLanguages(enabled: boolean) {
    frame.inert = !enabled;
    const at = [...languages.children].indexOf(document.activeElement!);
    languages.replaceChildren(
      ...(["en", "fr"] as const).map((l) => button(l === "en" ? "English" : "Français", "", () => void visit(l), { "aria-pressed": String(l === lang), disabled: !enabled })),
      button("Start again", "", () => void visit(lang), { disabled: !enabled }),
    );
    if (at >= 0) (languages.children[at] as HTMLElement).focus();
  }

  /** The visitor's own visit, with its pages counted. */
  async function visit(language: Lang) {
    const mine = ++turn;
    lang = language;
    windowTitle.textContent = "Your visit";
    drawLanguages(true);
    const doc = await load(frame, surveyAddress(file.id, lang));
    if (turn !== mine) return;
    const title = () => doc.querySelector("h1")?.textContent ?? "";
    let last = title();
    looked++;
    showScore();
    new MutationObserver(() => {
      if (title() === last) return;
      last = title();
      looked++;
      showScore();
    }).observe(doc.body, { childList: true, subtree: true });
  }

  async function open(id: string) {
    const mine = ++turn;
    let next: CaseFile;
    try {
      next = await loadCase(id);
    } catch {
      if (turn !== mine) return;
      heading.textContent = "This survey could not load";
      panel.replaceChildren(el("p", {}, "Its file did not arrive. The other surveys may still work."), el("div", { class: "actions" }, button("Try again", "first", () => void open(id))));
      drawLanguages(false);
      return;
    }
    if (turn !== mine) return;
    file = next;
    looked = 0;
    live.textContent = "";
    for (const [key, node] of windows) node.setAttribute("aria-pressed", String(key === id));
    heading.textContent = `Survey ${file.number}: what is wrong with it?`;
    panel.replaceChildren(...look());
    await visit("en");
  }

  function look() {
    const verdict = el("div", { class: "verdict", role: "status" });
    const choice = (value: string, ...label: (Node | string)[]) => el("label", {}, el("input", { type: "radio", name: "rule", value }), el("span", {}, ...label));
    const rules = el("div", { class: "rules", role: "radiogroup", "aria-label": "The rule this survey breaks" }, choice(NOTHING, "Nothing. This survey follows every rule."), ...REQUIREMENTS.map((r) => choice(r.id, el("b", {}, r.id), ` ${r.text}`)));
    const answer = () => {
      const chosen = rules.querySelector<HTMLInputElement>("input:checked")?.value;
      if (!chosen) return verdict.replaceChildren("Pick a rule first.");
      const right = file.kind === "harmless" ? chosen === NOTHING : file.breaks.includes(chosen);
      verdict.className = `verdict ${right ? "right" : "wrong"}`;
      verdict.replaceChildren(right ? `Yes. ${file.kind === "harmless" ? "This one has no bug." : `${file.title}.`}` : chosen === NOTHING ? "There is a bug in this one." : `Not ${chosen}. This survey follows that rule.`);
    };
    return [
      el("p", {}, "Take the survey, then pick the rule it breaks. Four of the 23 surveys have no bug."),
      el("div", { class: "actions" }, button("Watch the agent test it", "first", () => void agent()), button("Check my answer", "second", answer)),
      verdict,
      rules,
      score,
    ];
  }

  async function agent() {
    const mine = ++turn;
    showWindow();
    drawLanguages(false);
    const report = file.report;
    if (!report) {
      heading.textContent = file.kind === "harmless" ? (file.otherReports.length ? "The agent raised a false alarm" : "The agent reported nothing, and it was right") : "The agent missed this one";
      panel.replaceChildren(
        el("p", {}, `It read ${count(file.pages, "page")}, in English and in French. ${file.kind !== "harmless" ? `The planted bug: ${lowerFirst(file.title)}.` : file.id === "clean" ? "This survey has no bug: it follows every rule." : `This survey has no bug. It only has a harmless difference: ${lowerFirst(file.title)}.`}`),
        ...(file.otherReports.length ? [] : [el("p", {}, "It wrote no test, so there is nothing to replay. Its whole visit is listed below.")]),
        ...file.otherReports.map((r) => el("p", { class: "quoted" }, `${r.requirement}: ${r.title}`)),
        el("div", { class: "actions" }, next()),
        fullLog(true),
      );
      drawLanguages(true);
      heading.focus({ preventScroll: true });
      return;
    }
    windowTitle.textContent = "The agent’s visit";
    const steps = el("ol", { class: "steps" });
    const pace = {
      delay: pause(report.test.steps.length, calm.matches ? 250 : 650, 9000),
      onStep: (step: Step) => {
        steps.append(el("li", {}, say(step)));
        steps.scrollTop = steps.scrollHeight;
      },
      stopped: () => turn !== mine,
    };
    heading.textContent = "The agent is testing";
    panel.replaceChildren(
      el("p", {}, `It read ${count(file.pages, "page")} of this survey. This is the visit where it found the bug, replayed step by step on the real survey.`),
      el("div", { class: "actions" }, // It appears where "Watch the agent test it" was: the second half of a double click must not press it.
        button("Skip to the bug", "second", (click) => {
          if (click.detail < 2) pace.delay = 0;
        })),
      steps,
    );
    heading.focus({ preventScroll: true });
    try {
      lang = report.test.lang;
      drawLanguages(false);
      const session = await frameSurvey(frame, file.id, false, pace)(lang);
      for (const step of report.test.steps) {
        const done = await session.perform(step);
        if (!done.ok) throw new Error(done.error);
      }
      if (turn === mine) showReport(steps);
    } catch (error) {
      if (error instanceof Stopped || turn !== mine) return;
      heading.textContent = "The replay stopped";
      panel.replaceChildren(el("p", {}, error instanceof Error ? error.message : String(error)), el("div", { class: "actions" }, next()));
      drawLanguages(true);
    }
  }

  function showReport(steps: HTMLElement) {
    const report = file.report!;
    const { length } = report.test.steps;
    const tests = el("div", { class: "tests" });
    const run = async (repaired: boolean, control: HTMLButtonElement) => {
      const mine = ++turn;
      showWindow();
      control.disabled = true;
      lang = report.test.lang;
      drawLanguages(false);
      windowTitle.textContent = repaired ? "Its test, on the fixed survey" : "Its test, on this survey";
      const line = el("p", { class: "result" }, "Running…");
      control.before(line);
      try {
        const result = await runTest(frameSurvey(frame, file.id, repaired, { delay: calm.matches ? 0 : pause(report.test.steps.length, 140, 2500), stopped: () => turn !== mine }), report.test);
        if (result.outcome === "cannot_run") {
          line.className = "result";
          line.textContent = `The test could not run. ${result.error}`;
          control.disabled = false;
          return drawLanguages(true);
        }
        const passes = result.outcome === "passes";
        line.className = `result ${passes ? "passes" : "fails"}`;
        line.replaceChildren(el("b", {}, passes ? "Passes" : "Fails"), ` on the ${repaired ? "fixed survey" : "survey"}. ${result.found}`);
        live.textContent = line.textContent;
        if (repaired) {
          const proof = el("p", { class: "proof", tabindex: "-1" }, "So this bug is what makes it fail. That is how every report is graded.");
          control.replaceWith(proof);
          proof.focus({ preventScroll: true });
        } else {
          const second = button("Fix the bug and run the test again", "first", () => void run(true, second));
          control.replaceWith(second);
          second.focus({ preventScroll: true });
        }
        drawLanguages(true);
        if (narrow.matches) line.scrollIntoView({ block: "center" });
      } catch (error) {
        if (error instanceof Stopped || turn !== mine) return;
        line.className = "result";
        line.textContent = `The test could not run. ${error instanceof Error ? error.message : String(error)}`;
        control.disabled = false;
        drawLanguages(true);
      }
    };
    const first = button("Run its test", "first", () => void run(false, first));
    tests.append(first);
    heading.textContent = report.title;
    const code = playwrightCode(`${report.requirement}: ${report.title}`, report.test, report.used, `https://your-survey.example/?lang=${report.test.lang}`);
    panel.replaceChildren(
      el("p", { class: "quoted" }, el("b", {}, `${report.requirement} `), REQUIREMENTS.find((r) => r.id === report.requirement)?.text),
      el("p", {}, el("b", {}, "The test it wrote. "), length ? `After ${count(length, "step")}, ${should(report.test.expectation)}` : sentence(report.test.expectation)),
      tests,
      el("details", {}, el("summary", {}, "The same test in Playwright"), el("pre", { tabindex: "0" }, el("code", {}, code))),
      ...(length ? [el("details", {}, el("summary", {}, length === 1 ? "The step" : `The ${length} steps`), steps)] : []),
      fullLog(false),
      el("div", { class: "actions" }, next()),
    );
    drawLanguages(true);
    heading.focus({ preventScroll: true });
    live.textContent = `The agent reports: ${report.title}`;
  }

  const fullLog = (isOpen: boolean) =>
    el("details", { open: isOpen }, el("summary", {}, `Everything the agent did (${count(file.pages, "page")} read)`), el("ol", { class: "log" }, ...file.log.map((l) => el("li", { class: l.kind }, l.text))));

  function next() {
    const at = cases.findIndex((c) => c.id === file.id);
    const { id } = cases[(at + 1) % cases.length]!;
    return button("Next survey", "second", async () => {
      await open(id);
      heading.focus({ preventScroll: true });
      // The panel is shorter than the one it replaces, which can leave the new survey above the screen.
      if (!narrow.matches && heading.getBoundingClientRect().top < 0) node.scrollIntoView({ block: "start" });
      showWindow();
    });
  }

  const survey = el("div", { class: "window" }, el("div", { class: "window-bar" }, windowTitle, languages), frame);
  /** On a small screen the survey is above the panel: bring it back in view before something plays in it. */
  const showWindow = () => narrow.matches && survey.scrollIntoView({ block: "start" });

  const node = el(
    "section",
    { id: "game", class: "game", "aria-label": "Find the bug" },
    train,
    el("div", { class: "table" }, el("div", { class: "side" }, heading, panel), survey),
    live,
  );
  return { node, open };
}
