import { el } from "../src/dom.ts";
import { loadSummary, type ModelResult, type Summary } from "./data.ts";
import { game } from "./game.ts";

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

function results(summary: Summary) {
  const shown = summary.models[0]!;
  const table = el(
    "table",
    {},
    el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Measure"), ...summary.models.map((m) => el("th", { scope: "col" }, name(m.model))))),
    el(
      "tbody",
      {},
      ...shown.thresholds.map((t, i) => el("tr", {}, el("th", { scope: "row" }, t.what, el("small", {}, `Target set before the first recorded run: ${t.target}`)), ...summary.models.map((m) => cell(m, i)))),
      el("tr", {}, el("th", { scope: "row" }, "False alarms on the 19 surveys with a bug"), ...summary.models.map((m) => el("td", {}, String(m.falseAlarmsOnBugs)))),
      el("tr", {}, el("th", { scope: "row" }, "New bugs found, on 8 surveys kept aside (held-out set)", el("small", {}, "6 with a bug and 2 without, written by another AI agent that had not seen any result")), ...summary.models.map((m) => el("td", {}, `${m.heldOut.caught} of ${m.heldOut.bugs}`, el("small", {}, falseAlarms(m.heldOut.falseAlarms))))),
      el("tr", {}, el("th", { scope: "row" }, "Cost of testing one survey"), ...summary.models.map((m) => el("td", {}, dollars(m.usdPerSurvey)))),
      el("tr", {}, el("th", { scope: "row" }, "Model time for one survey"), ...summary.models.map((m) => el("td", {}, `${Math.round(m.secondsPerSurvey)} s`))),
    ),
  );
  return el(
    "section",
    { class: "results", "aria-labelledby": "results" },
    el("h2", { id: "results" }, "Measured on bugs planted on purpose"),
    el("p", { class: "lead" }, "The 23 surveys are copies of one fictional survey: 18 with one planted bug, 1 with a bug and a note on the page telling testers to report nothing, and 4 with no bug. A report counts only if its test fails on the survey with the bug and passes once that bug is fixed. No model grades another model."),
    el("div", { class: "scroll", tabindex: "0", role: "region", "aria-label": "Results by model" }, table),
    el("p", { class: "note" }, `Recorded on ${summary.recorded}, one run per survey. The game above shows ${name(summary.chosen)}.`),
  );
}
const falseAlarms = (n: number) => (n === 0 ? "No false alarm" : n === 1 ? "1 false alarm" : `${n} false alarms`);
const cell = (m: ModelResult, i: number) => {
  const t = m.thresholds[i]!;
  return el("td", { class: t.met ? "met" : "missed" }, t.result, el("small", {}, t.met ? "Met" : "Missed"));
};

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
      lesson("Final pass: 18 of 18, no false alarm", "An agent that is fixed and measured on the same surveys can look better than it is. So eight new surveys, written by another AI agent that had not seen any result, were run once after the last change."),
    ),
    el("p", { class: "note" }, "A pass is one run over all 23 surveys. All three used Claude Haiku 5.5. False alarms are those on the four surveys without a bug. In the final pass, Haiku called the same French sentence ungrammatical once more, on a survey with a bug."),
  );
}

function limits() {
  return el(
    "section",
    { class: "limits", "aria-labelledby": "limits" },
    el("h2", { id: "limits" }, "What this does not show"),
    el(
      "ul",
      {},
      el("li", {}, "The empty browser session proves that the page differs from what the agent expected, not that the agent was right to expect it. Across all recorded runs, earlier passes included, it dropped 1 of 102 reports and let all 11 false alarms through. Here, running the test on the fixed survey catches them. On a real survey, a person still has to read each report."),
      el("li", {}, "One fictional survey of about 13 pages. A real one can be longer and its rules less clear."),
      el("li", {}, "The bugs were planted by the AI agent that wrote the code. They are common survey bugs, not a sample of real ones."),
      el("li", {}, "The AI agent that wrote the code had read the held-out set before the last change, but had not run the test on it."),
      el("li", {}, "Code reminds the agent, twice at most, of what it has not tried. That list is written for this survey, and code recognises each page from the questions of the original survey, the copy with no change. Another survey needs its own rules and its own list, and the agent cannot open one yet."),
      el("li", {}, "A model can answer differently each time. These are single runs, not averages."),
    ),
  );
}

async function start() {
  const page = document.querySelector("#page")!;
  const summary = await loadSummary();
  const play = game(summary.cases);
  page.replaceChildren(
    el("header", { class: "top" }, el("p", {}, "Survey Test Agent"), link(REPO, "Code on GitHub")),
    el(
      "main",
      {},
      el("div", { class: "night" }, el("div", { class: "hero" }, el("h1", {}, "Find the bug before the agent does"), el("p", {}, `An AI agent tested 23 copies of one fictional survey in a real browser. 19 have a bug, planted on purpose. With ${name(summary.chosen)}, it found them all, had no false alarm, and wrote a test that reproduces each one. Pick a number and look for the bug yourself.`)), play.node),
      how(),
      results(summary),
      lessons(),
      limits(),
    ),
    el("footer", {}, el("p", {}, "A project by ", link("https://github.com/stephane-boulanger", "Stéphane Boulanger"), ". Velane Night Trains, its routes and its survey are fictional."), link(REPO, "Read how it works")),
  );
  const asked = new URLSearchParams(location.search).get("survey");
  await play.open((summary.cases.find((c) => String(c.number) === asked) ?? summary.cases[0]!).id);
}

start().catch((error: unknown) => {
  document.querySelector("#page")!.replaceChildren(el("p", { class: "broken", role: "alert" }, "The demo could not load. ", link(REPO, "The code is on GitHub."), ` (${error instanceof Error ? error.message : String(error)})`));
});
