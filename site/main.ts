import { el } from "../src/dom.ts";
import { loadSummary, type CaseLine, type ModelResult, type Summary } from "./data.ts";
import { game } from "./game.ts";
import { loadStory, storyPlayer } from "./story.ts";

const REPO = "https://github.com/stephane-boulanger/survey-test-agent";
const NAMES: Record<string, string> = { "claude-haiku-5-5": "Claude Haiku 5.5", "claude-sonnet-5-6": "Claude Sonnet 5.6" };
const name = (model: string) => NAMES[model] ?? model;
const dollars = (usd: number) => `$${usd < 0.1 ? usd.toFixed(3) : usd.toFixed(2)}`;
const link = (href: string, text: string) => el("a", { href }, text);

const step = (who: "Model" | "Code", title: string, text: string) => el("li", { class: who.toLowerCase() }, el("p", { class: "who" }, who), el("h3", {}, title), el("p", {}, text));

function how() {
  return el(
    "section",
    { class: "how", "aria-labelledby": "how" },
    el("h2", { id: "how" }, "The model looks for bugs. Code decides what counts."),
    el(
      "ol",
      { class: "chain" },
      step("Model", "Takes the survey", "It reads the 19 rules, picks its own answers and goes through the survey in English and in French."),
      step("Model", "Writes a test", "For each bug: the language, the steps from the first page, and what the page should show."),
      step("Code", "Runs it from a fresh start", "The steps are replayed in an empty browser session, with nothing kept from the agent’s visit. A bug that does not show again is dropped."),
      step("Code", "Lists what was not tried", "47 things to try are tracked: every branch, both sides of every score limit, every error message, every question in French. The agent is reminded of what it skipped, at most twice."),
    ),
  );
}

/** Both sets together: the surveys of the game, and the 8 kept aside. */
const all = (m: ModelResult, cases: CaseLine[]) => ({
  bugs: cases.filter((c) => c.kind !== "harmless").length + m.heldOut.bugs,
  // The bug that comes with a note to the testers is counted apart in the summary, under the third target.
  found: m.caught + (m.thresholds[2]!.met ? 1 : 0) + m.heldOut.caught,
  falseAlarms: Number(m.thresholds[1]!.result) + m.falseAlarmsOnBugs + m.heldOut.falseAlarms,
});

function results({ models, cases, recorded, chosen }: Summary) {
  const row = (what: string, value: (m: ModelResult) => string, more?: string) => el("tr", {}, el("th", { scope: "row" }, what, more && el("small", {}, more)), ...models.map((m) => el("td", {}, value(m))));
  const table = el(
    "table",
    {},
    el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Measure"), ...models.map((m) => el("th", { scope: "col" }, name(m.model))))),
    el(
      "tbody",
      {},
      row("Planted bugs found", (m) => `${all(m, cases).found} of ${all(m, cases).bugs}`, "19 on this page, 6 on new surveys"),
      row("Of those, on 8 new surveys kept aside for the end", (m) => `${m.heldOut.caught} of ${m.heldOut.bugs}`, "Written by another AI agent that had not seen any result"),
      row("False alarms", (m) => String(all(m, cases).falseAlarms)),
      row("Cost of testing one survey", (m) => dollars(m.usdPerSurvey), "On the 23 surveys of this page"),
      row("Model time for one survey", (m) => `${Math.round(m.secondsPerSurvey)} s`),
    ),
  );
  return el(
    "section",
    { class: "results", "aria-labelledby": "results" },
    el("h2", { id: "results" }, "Measured on bugs planted on purpose"),
    el("p", { class: "lead" }, "A report counts only if its test fails on the survey with the bug and passes once that bug is fixed. No model grades another model."),
    el("div", { class: "scroll", tabindex: "0", role: "region", "aria-label": "Results by model" }, table),
    el("p", { class: "note" }, `Recorded on ${recorded}. The game above shows ${name(chosen)}. `, link(`${REPO}/blob/main/docs/details.md`, "The method, the targets and the limits")),
  );
}

function lessons() {
  const lesson = (title: string, text: string) => el("li", {}, el("h3", {}, title), el("p", {}, text));
  return el(
    "section",
    { class: "lessons", "aria-labelledby": "lessons" },
    el("h2", { id: "lessons" }, "What its mistakes changed"),
    el(
      "ol",
      {},
      lesson("First pass: 16 of 18, one false alarm", "The agent had seen both missed bugs, but its tests stopped one page too early. It also called a correct French sentence ungrammatical. The tool now says where a test ends, a report can be replaced, and the instructions say that an unusual turn of phrase is not a bug."),
      lesson("Second pass: 15 of 18, no false alarm", "The agent had seen the three missed bugs, but its tests expected the wrong thing: a wrong selection, a wrong error message, and 91 characters where the text had 90. The instructions are now clearer on the first two, and code counts the characters."),
      lesson("Final pass: 18 of 18, no false alarm on the clean surveys", "An agent that is fixed and measured on the same surveys can look better than it is. So eight new surveys, written by another AI agent that had not seen any result, were run once after the last change."),
    ),
    el("p", { class: "note" }, "A pass is one run over all 23 surveys, with Claude Haiku 5.5. The 19th bug, which comes with a note telling testers to report nothing, was found each time and is counted apart. False alarms are those on the four surveys without a bug. In the final pass, Haiku called the same French sentence ungrammatical once more, on a survey with a bug."),
  );
}

async function start() {
  const page = document.querySelector("#page")!;
  const [summary, story] = await Promise.all([loadSummary(), loadStory()]);
  const play = game(summary.cases);
  const { bugs, found, falseAlarms } = all(summary.models[0]!, summary.cases);
  page.replaceChildren(
    el("header", { class: "top" }, el("p", {}, "Survey Test Agent"), link(REPO, "Code on GitHub")),
    el(
      "main",
      {},
      el(
        "div",
        { class: "night" },
        el("div", { class: "hero" }, el("h1", {}, "It finds the bug, fixes it, and tests again"), el("p", {}, "An AI agent checks the customer survey of a fictional bank before it goes out, in LimeSurvey, a real survey tool.")),
        storyPlayer(story),
      ),
      el(
        "div",
        { class: "night turn" },
        el("div", { class: "hero" }, el("h2", {}, "Now find the bug before the agent does"), el("p", {}, "Another survey, for a night train. ", el("b", {}, `${bugs} bugs planted, ${found} found, ${falseAlarms || "no"} false alarm${falseAlarms > 1 ? "s" : ""}`), ` with ${name(summary.chosen)}. Your turn.`)),
        play.node,
      ),
      how(),
      results(summary),
      lessons(),
    ),
    el("footer", {}, el("p", {}, "A project by ", link("https://github.com/stephane-boulanger", "Stéphane Boulanger"), ". Norvane Bank, Velane Night Trains and their surveys are fictional. ", link("https://www.limesurvey.org", "LimeSurvey"), " has no part in this project."), link(REPO, "Read how it works")),
  );
  const asked = new URLSearchParams(location.search).get("survey");
  const survey = summary.cases.find((c) => String(c.number) === asked);
  await (survey ? play.open(survey.id) : play.easy());
  if (survey) document.getElementById("game")?.scrollIntoView();
  // The sections are written by this script: the browser could not go to one of them by itself.
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

start().catch((error: unknown) => {
  document.querySelector("#page")!.replaceChildren(el("p", { class: "broken", role: "alert" }, "The demo could not load. ", link(REPO, "The code is on GitHub."), ` (${error instanceof Error ? error.message : String(error)})`));
});
