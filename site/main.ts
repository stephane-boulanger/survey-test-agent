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
      step("Model", "Plays the survey", "It reads the 19 rules, picks its own answers and goes through the survey in English and in French."),
      step("Model", "Writes a test", "For each bug: the language, the steps from the first page, and what the page should show."),
      step("Code", "Runs it from a fresh start", "A new browser replays the steps. A bug that does not show again is dropped before anyone reads it."),
      step("Code", "Lists what was not tried", "Every branch and limit of the survey is tracked. The agent is reminded of what it skipped, at most twice."),
    ),
  );
}

function results(summary: Summary) {
  const shown = summary.models[0]!;
  const table = el(
    "table",
    {},
    el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Set before the first run"), ...summary.models.map((m) => el("th", { scope: "col" }, name(m.model))))),
    el(
      "tbody",
      {},
      ...shown.thresholds.map((t, i) => el("tr", {}, el("th", { scope: "row" }, t.what, el("small", {}, `Target: ${t.target}`)), ...summary.models.map((m) => cell(m, i)))),
      el("tr", {}, el("th", { scope: "row" }, "New bugs found, on a control set", el("small", {}, "Written after the agent was final, by an agent that had not seen its results")), ...summary.models.map((m) => el("td", {}, `${m.control.caught} of ${m.control.bugs}`, el("small", {}, falseAlarms(m.control.falseAlarms))))),
      el("tr", {}, el("th", { scope: "row" }, "Cost of testing one survey"), ...summary.models.map((m) => el("td", {}, dollars(m.usdPerSurvey)))),
      el("tr", {}, el("th", { scope: "row" }, "Model time for one survey"), ...summary.models.map((m) => el("td", {}, `${Math.round(m.secondsPerSurvey)} s`))),
    ),
  );
  return el(
    "section",
    { class: "results", "aria-labelledby": "results" },
    el("h2", { id: "results" }, "Measured on bugs planted on purpose"),
    el("p", { class: "lead" }, "A report counts only if its test fails on the survey with the bug and passes once that bug is repaired. No model grades another model."),
    el("div", { class: "scroll", tabindex: "0", role: "region", "aria-label": "Results by model" }, table),
    el("p", { class: "note" }, `Recorded on ${summary.recorded}, one run per survey. The game above shows ${name(summary.chosen)}.`),
  );
}
const falseAlarms = (n: number) => (n === 0 ? "No false alarm" : n === 1 ? "1 false alarm" : `${n} false alarms`);
const cell = (m: ModelResult, i: number) => {
  const t = m.thresholds[i]!;
  return el("td", { class: t.met ? "met" : "missed" }, t.result, el("small", {}, t.met ? "Met" : "Missed"));
};

function limits() {
  return el(
    "section",
    { class: "limits", "aria-labelledby": "limits" },
    el("h2", { id: "limits" }, "What this does not show"),
    el(
      "ul",
      {},
      el("li", {}, "One invented survey of about 13 pages. A real one can be longer and its rules less clear."),
      el("li", {}, "The bugs were planted by the author of the agent. They are common survey faults, not a sample of real ones."),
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
      el("div", { class: "night" }, el("div", { class: "hero" }, el("h1", {}, "Find the bug before the agent does"), el("p", {}, "An AI agent tested these 23 surveys in a real browser. For each bug it wrote a test that proves it. A window is lit when the agent was right.")), play.node),
      how(),
      results(summary),
      limits(),
    ),
    el("footer", {}, el("p", {}, "Velane Night Trains, its routes and its survey are invented."), link(REPO, "Read how it works")),
  );
  const asked = new URLSearchParams(location.search).get("survey");
  await play.open((summary.cases.find((c) => String(c.number) === asked) ?? summary.cases[0]!).id);
}

start().catch((error: unknown) => {
  document.querySelector("#page")!.replaceChildren(el("p", { class: "broken", role: "alert" }, "The demo could not load. ", link(REPO, "The code is on GitHub."), ` (${error instanceof Error ? error.message : String(error)})`));
});
