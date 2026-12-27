// The game: three easy surveys, then all 23, most with one planted bug. The visitor looks for it, the agent's own visit
// is played, then its test runs on the survey and on the repaired one. Each part uses the real survey and the real code.

import { button, el } from "../src/dom.ts";
import type { Step } from "../src/browser/view.ts";
import { REQUIREMENTS } from "../src/survey/spec.ts";
import type { Lang } from "../src/survey/types.ts";
import { playwrightCode, runTest } from "../src/tester/bug-test.ts";
import { sentence, type Expectation } from "../src/tester/expectation.ts";
import { answersAt, EASY, hint } from "./clues.ts";
import { loadCase, type CaseFile, type CaseLine } from "./data.ts";
import { compare, frameSurvey, load, Stopped, surveyAddress, wait, type Pace } from "./frame.ts";

const NOTHING = "none";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 980px)");
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
/** What the page should do, ready to follow "After 12 steps,". */
const should = (e: Expectation) => (e.page_should === "have_selected" ? `the page should show as selected: ${e.answers.join(", ") || "nothing"}.` : lowerFirst(sentence(e)));
const time = (seconds: number) => (seconds < 60 ? `${Math.round(seconds)}\u00a0s` : `${Math.floor(seconds / 60)}\u00a0min\u00a0${Math.floor(seconds % 60)}\u00a0s`);
/** A long visit plays faster, so that none lasts more than about ten seconds. */
const pause = (steps: number, longest: number, total: number) => Math.min(longest, Math.round(total / Math.max(steps, 1)));
const short = (text: string) => (text.length > 40 ? `${text.slice(0, 40)}…` : text);
const say = (step: Step) => (step.do === "write" ? `Wrote “${short(step.text)}”` : step.do === "press" ? `Pressed ${step.target}` : `Chose ${step.target}`);

/** One survey on screen, with the pointer of the agent over it and the verdict of its test under it. */
function surveyWindow(name: string, ...controls: Node[]) {
  const frame = el("iframe", { title: name, class: "survey" });
  const cursor = el("span", { class: "cursor", "aria-hidden": "true" });
  const title = el("p", { class: "window-title" });
  const band = el("p", { class: "band", "aria-hidden": "true" });
  const node = el("div", { class: "window" }, el("div", { class: "window-bar" }, title, ...controls), el("div", { class: "screen" }, frame, cursor), band);
  const verdict = (passes?: boolean) => {
    band.className = `band ${passes === undefined ? "" : passes ? "passes" : "fails"}`;
    band.textContent = passes === undefined ? "" : passes ? "✓ Test passes" : "✗ Test fails";
  };
  return { node, frame, cursor, title, verdict };
}

export function game(cases: CaseLine[]) {
  const panel = el("div", { class: "panel" });
  const live = el("p", { class: "visually-hidden", role: "status" });
  const languages = el("div", { class: "languages", role: "group", "aria-label": "Language of the survey" });
  const shown = surveyWindow("The survey under test", languages);
  const stage = el("div", { class: "stage" }, shown.node);
  const heading = el("h2", { tabindex: "-1" });
  const windows = new Map(cases.map((c) => [c.id, button(String(c.number), c.status === "found" || c.status === "quiet" ? "lit" : "dark", () => void open(c.id), { "aria-label": `Survey ${c.number}, the agent was ${c.status === "found" || c.status === "quiet" ? "right" : "wrong"}` })]));
  const train = el(
    "div",
    { class: "train", role: "group", "aria-label": "Choose a survey" },
    ...[0, 8, 16].map((from) => el("div", { class: "coach" }, ...cases.slice(from, from + 8).map((c) => windows.get(c.id)!))),
  );
  /** On a small screen the answers are above the survey: this button under it goes back to them. */
  const answerNow = button("Seen it? Give your answer", "first answer-now", () => {
    table.scrollIntoView({ block: "start" });
    heading.focus({ preventScroll: true });
  });
  const table = el("div", { class: "table" }, el("div", { class: "side" }, heading, panel), stage, answerNow);

  let file: CaseFile;
  /** The place in the easy start, or null when all the surveys are played. */
  let round: number | null = null;
  let lang: Lang = "en";
  let looked = 0;
  let misses = 0;
  let began = 0;
  /** The seconds the visitor needed to find the bug, once they have. */
  let you: number | null = null;
  /** Each new action takes the next number, so whatever was still playing knows it must stop. */
  let turn = 0;

  const score = el("p", { class: "score" });
  const showScore = () => score.replaceChildren(el("b", {}, "Pages you read: "), String(looked), el("span", {}, " · "), el("b", {}, "Pages the agent read: "), String(file.pages));

  /** While the agent or its test plays, the survey takes no click: one from the visitor would change the result. */
  function drawLanguages(enabled: boolean) {
    shown.frame.inert = !enabled;
    const at = [...languages.children].indexOf(document.activeElement!);
    languages.replaceChildren(
      ...(["en", "fr"] as const).map((l) => button(l === "en" ? "English" : "Français", "", () => void visit(l), { "aria-pressed": String(l === lang), disabled: !enabled })),
      button("Start again", "", () => void visit(lang), { disabled: !enabled }),
    );
    if (at >= 0) (languages.children[at] as HTMLElement).focus();
  }

  /** Back to one survey on screen, without the verdict of a test. */
  function clearStage() {
    shown.verdict();
    shown.cursor.classList.remove("on");
    stage.classList.remove("two");
    while (stage.children.length > 1) stage.lastChild!.remove();
  }

  /** The visitor's own visit, with its pages counted. */
  async function visit(language: Lang) {
    const mine = ++turn;
    lang = language;
    shown.title.textContent = "Your visit";
    clearStage();
    drawLanguages(true);
    const doc = await load(shown.frame, surveyAddress(file.id, lang));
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

  /** Opens a survey, with four answers when it is part of the easy start, and with the 19 rules when it is not. */
  async function open(id: string, easy: number | null = null) {
    const mine = ++turn;
    let next: CaseFile;
    try {
      next = await loadCase(id);
    } catch {
      if (turn !== mine) return;
      heading.textContent = "This survey could not load";
      panel.replaceChildren(el("p", {}, "Its file did not arrive. The other surveys may still work."), el("div", { class: "actions" }, button("Try again", "first", () => void open(id, easy))));
      drawLanguages(false);
      return;
    }
    if (turn !== mine) return;
    file = next;
    round = easy;
    looked = 0;
    misses = 0;
    you = null;
    began = performance.now();
    live.textContent = "";
    table.classList.remove("showing");
    train.hidden = round !== null;
    for (const [key, node] of windows) node.setAttribute("aria-pressed", String(key === id));
    heading.textContent = round === null ? `Survey ${file.number}: what is wrong with it?` : "What is wrong here?";
    panel.replaceChildren(...(round === null ? lookWithRules() : lookWithFour(round)));
    await visit("en");
  }

  /** Goes to another survey from inside the panel, whose button is about to disappear: the focus goes to the new question. */
  async function go(id: string, easy: number | null = null) {
    await open(id, easy);
    heading.focus({ preventScroll: true });
    // The panel is shorter than the one it replaces, which can leave the new question above the screen.
    if (table.getBoundingClientRect().top < 0) (round === null ? node : table).scrollIntoView({ block: "start" });
  }

  /** The verdict stays long enough to be read, then the agent shows what it did with the same bug. */
  async function won(verdict: HTMLElement, text: string) {
    const mine = ++turn;
    you ??= (performance.now() - began) / 1000;
    verdict.className = "verdict right";
    verdict.textContent = text;
    if (!file.report) return;
    await wait(1500);
    if (turn === mine) await agent();
  }

  function lookWithFour(at: number) {
    const verdict = el("div", { class: "verdict", role: "status" });
    const answers = answersAt(at).map(({ id, text }) =>
      button(text, "answer", (click) => {
        const chosen = click.currentTarget as HTMLElement;
        if (chosen.getAttribute("aria-disabled")) return;
        if (id !== file.id) {
          chosen.setAttribute("aria-disabled", "true");
          verdict.className = "verdict wrong";
          verdict.textContent = `Not that one. ${hint(file.id, ++misses, file.report!.test.lang)}`;
          return;
        }
        for (const other of answers) other.setAttribute("aria-disabled", "true");
        chosen.classList.add("right");
        void won(verdict, "Yes, you found it! Now watch the agent.");
      }),
    );
    return [
      el("p", { class: "round" }, `Easy start, ${at + 1} of ${EASY.length}. ${EASY[at]!.lead}`),
      el("div", { class: "answers", role: "group", "aria-label": "What is wrong?" }, ...answers),
      verdict,
      el("div", { class: "actions" }, button("Watch the agent", "second", () => void agent()), button("All 23 surveys", "plain", () => void go(cases[0]!.id))),
    ];
  }

  function lookWithRules() {
    const verdict = el("div", { class: "verdict", role: "status" });
    const choice = (value: string, ...label: (Node | string)[]) => el("label", {}, el("input", { type: "radio", name: "rule", value }), el("span", {}, ...label));
    const rules = el("div", { class: "rules", role: "radiogroup", "aria-label": "The rule this survey breaks" }, choice(NOTHING, "Nothing. This survey follows every rule."), ...REQUIREMENTS.map((r) => choice(r.id, el("b", {}, r.id), ` ${r.text}`)));
    const answer = () => {
      const chosen = rules.querySelector<HTMLInputElement>("input:checked")?.value;
      if (!chosen) return verdict.replaceChildren("Pick a rule first.");
      if (file.kind === "harmless" ? chosen === NOTHING : file.breaks.includes(chosen)) return void won(verdict, `Yes. ${file.kind === "harmless" ? "This one has no bug." : `${file.title}.`}`);
      verdict.className = "verdict wrong";
      verdict.textContent = `${chosen === NOTHING ? "There is a bug in this one." : `Not ${chosen}. This survey follows that rule.`} ${hint(file.id, ++misses, file.report?.test.lang ?? "en")}`;
    };
    return [
      el("p", {}, "Take the survey, then pick the rule it breaks. Four of the 23 surveys have no bug."),
      el("div", { class: "actions" }, button("Watch the agent test it", "first", () => void agent()), button("Check my answer", "second", answer)),
      verdict,
      rules,
      score,
      el("div", { class: "actions" }, button("Back to the easy start", "plain", () => void go(EASY[0]!.id, 0))),
    ];
  }

  /** What the agent did with this survey: its visit, then its test on the survey and on the repaired one, side by side. */
  async function agent() {
    const mine = ++turn;
    const { report } = file;
    clearStage();
    table.classList.add("showing");
    showStage();
    drawLanguages(false);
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
    const { test } = report;
    const steps = el("ol", { class: "steps" });
    const results = el("div", { class: "tests" });
    const pace: Pace = {
      delay: pause(test.steps.length, calm.matches ? 250 : 800, 9000),
      cursor: calm.matches ? undefined : shown.cursor,
      onStep: (step) => {
        steps.append(el("li", {}, say(step)));
        steps.scrollTop = steps.scrollHeight;
      },
      stopped: () => turn !== mine,
    };
    let skipped = false;
    // It appears where "Watch the agent" was: the second half of a double click must not press it.
    const skip = button("Skip to the result", "second", (click) => {
      if (click.detail > 1) return;
      skipped = true;
      pace.delay = 0;
    });
    const beat = async (ms: number) => {
      if (!skipped) await wait(ms);
      if (turn !== mine) throw new Stopped();
    };

    shown.title.textContent = "The agent’s visit";
    heading.textContent = "Watch the agent find it";
    panel.replaceChildren(el("p", {}, `Its own visit, not yours: it read ${count(file.pages, "page")}, and this is how it reached the bug.`), el("div", { class: "actions" }, skip), steps);
    heading.focus({ preventScroll: true });
    try {
      lang = test.lang;
      drawLanguages(false);
      const session = await frameSurvey(shown.frame, file.id, false, pace)(lang);
      for (const step of test.steps) {
        const done = await session.perform(step);
        if (!done.ok) throw new Error(done.error);
      }
      await beat(900);
    } catch (error) {
      if (error instanceof Stopped || turn !== mine) return;
      heading.textContent = "The replay stopped";
      panel.replaceChildren(el("p", {}, error instanceof Error ? error.message : String(error)), el("div", { class: "actions" }, next()));
      drawLanguages(true);
      return;
    }

    const fixed = surveyWindow("The same survey, with the bug fixed");
    fixed.frame.inert = true;
    fixed.title.textContent = "The survey, fixed";
    shown.title.textContent = "The survey";
    heading.textContent = "Now its test runs twice";
    const inWords = el("p", {}, el("b", {}, "The test. "), test.steps.length ? `After ${count(test.steps.length, "step")}, ${should(test.expectation)}` : sentence(test.expectation));
    panel.replaceChildren(inWords, el("div", { class: "actions" }, skip), results);
    stage.append(fixed.node);
    stage.classList.add("two");
    showStage();
    const quick = { delay: skipped || calm.matches ? 0 : pause(test.steps.length, 500, 3500), stopped: () => turn !== mine };
    try {
      const [here, there] = await Promise.all(
        [shown, fixed].map((w, i) => runTest(frameSurvey(w.frame, file.id, i === 1, { ...quick, cursor: pace.cursor && w.cursor }), test)),
      ) as [Awaited<ReturnType<typeof runTest>>, Awaited<ReturnType<typeof runTest>>];
      // First where the pages differ, then the verdicts.
      await beat(200);
      for (const { cursor } of [shown, fixed]) cursor.classList.remove("on");
      compare(shown.frame, fixed.frame, test.expectation);
      for (const [result, w, name] of [[here, shown, "this survey"], [there, fixed, "the fixed one"]] as const) {
        if (result.outcome === "cannot_run") throw new Error(result.error);
        const passes = result.outcome === "passes";
        await beat(700);
        w.verdict(passes);
        results.append(el("p", { class: `result ${passes ? "passes" : "fails"}` }, el("b", {}, passes ? "Passes" : "Fails"), ` on ${name}.${passes || test.expectation.page_should === "not_show" ? "" : ` ${result.found}`}`));
      }
      await beat(700);
    } catch (error) {
      if (error instanceof Stopped || turn !== mine) return;
      heading.textContent = "The test could not run";
      panel.replaceChildren(el("p", {}, error instanceof Error ? error.message : String(error)), el("div", { class: "actions" }, button("Try again", "first", () => void agent()), next()));
      drawLanguages(true);
      return;
    }

    const line = cases.find((c) => c.id === file.id)!;
    const side = (who: string, main: string, more: string) => el("div", {}, el("dt", {}, who), el("dd", {}, el("b", {}, main), ` ${more}`));
    const code = playwrightCode(`${report.requirement}: ${report.title}`, test, report.used, `https://your-survey.example/?lang=${test.lang}`);
    const more = (title: string, ...content: Node[]) => el("details", {}, el("summary", {}, title), ...content);
    heading.textContent = you !== null ? "You found it. So did the agent." : "The agent found it";
    panel.replaceChildren(
      el("dl", { class: "duel" }, you !== null ? side("You", time(you), "to find this bug") : null, side("The agent", count(line.pages, "page"), `read in ${time(line.seconds)}, for $${line.usd.toFixed(2)}`)),
      el("p", {}, el("b", {}, "The bug. "), `${file.title}.`),
      // In the easy start, the verdicts under the two surveys are enough.
      ...(round === null ? [results] : []),
      el("p", { class: "proof" }, "Same steps, same check: only the bug makes the test fail."),
      el("div", { class: "actions" }, next()),
      more("The test it wrote, in Playwright", inWords, el("pre", { tabindex: "0" }, el("code", {}, code))),
      el("p", { class: "quoted" }, el("b", {}, `The rule it breaks${round === null ? ` (${report.requirement})` : ""}. `), REQUIREMENTS.find((r) => r.id === report.requirement)?.text),
      el("p", { class: "quoted" }, el("b", {}, "Its report. "), report.title),
      ...(test.steps.length ? [more(test.steps.length === 1 ? "The step" : `The ${test.steps.length} steps`, steps)] : []),
      fullLog(false),
    );
    drawLanguages(true);
    heading.focus({ preventScroll: true });
    live.textContent = [...results.children].map((r) => r.textContent).join(" ");
  }

  const fullLog = (isOpen: boolean) =>
    el("details", { open: isOpen }, el("summary", {}, `Everything the agent did (${count(file.pages, "page")} read)`), el("ol", { class: "log" }, ...file.log.map((l) => el("li", { class: l.kind }, l.text))));

  function next() {
    if (round !== null && round + 1 < EASY.length) {
      const at = round + 1;
      return button("Next bug", "first", () => void go(EASY[at]!.id, at));
    }
    if (round !== null) return button("Play all 23 surveys", "first", () => void go(cases[0]!.id));
    const at = cases.findIndex((c) => c.id === file.id);
    return button("Next survey", "first", () => void go(cases[(at + 1) % cases.length]!.id));
  }

  /** On a small screen, brings the survey back in view before something plays in it. */
  const showStage = () => narrow.matches && stage.scrollIntoView({ block: "start" });

  const node = el("section", { id: "game", class: "game", "aria-label": "Find the bug" }, train, table, live);
  return { node, open, easy: () => open(EASY[0]!.id, 0) };
}
