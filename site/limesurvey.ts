// The agent on LimeSurvey, a survey tool many teams use. The tests it wrote there are played from pictures of the real
// LimeSurvey pages: a visitor needs no server and no key.

import { button, el } from "../src/dom.ts";
import type { Step } from "../src/browser/view.ts";
import { REQUIREMENTS } from "../src/survey/spec.ts";
import type { BugTest } from "../src/tester/bug-test.ts";
import { wait } from "./frame.ts";

/** One page, and the place on it that matters: left, top, width and height, as parts of the picture. */
interface Shot {
  file: string;
  box: [number, number, number, number];
}
interface Bug {
  id: string;
  report: { requirement: string; title: string; found: string; test: BugTest };
  pages: number;
  seconds: number;
  usd: number;
  notTried: string[];
  /** One picture before each step, and one of the last page. */
  bug: Shot[];
  fixed: Shot[];
  fixedFound: string;
}
export interface Replay {
  tool: string;
  surveys: number;
  usd: number;
  tried: number;
  toTry: number;
  bugs: Bug[];
}

const FOLDER = "limesurvey";
const NAMES: Record<string, string> = {
  "french-leftover": "An answer left in English",
  "informed-too-early": "A question asked too soon",
  "bike-scale-reversed": "A scale upside down",
};
/** What each pair of pages shows, for someone who sees them for the first time. */
const LOOK: Record<string, string> = {
  "french-leftover": "The survey is in French, but its last answer still says “None of these”.",
  "informed-too-early": "The train was less than 1 hour late. This question is only for people who were 1 hour late or more.",
  "bike-scale-reversed": "Every scale must go from worst to best. This one starts with “Very satisfied”.",
};
const ORDER = Object.keys(NAMES);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const say = (step: Step) => (step.do === "write" ? `Wrote “${step.text}”` : step.do === "press" ? `Pressed ${step.target}` : `Chose ${step.target}`);

function pageWindow(title: string, fails: boolean) {
  const picture = el("img", { width: "360", height: "540", alt: "" });
  const mark = el("span", { class: `mark ${fails ? "bad" : "good"}`, "aria-hidden": "true" });
  const cursor = el("span", { class: "cursor", "aria-hidden": "true" });
  const band = el("p", { class: "band" });
  const node = el("div", { class: `window ${fails ? "" : "fixed"}` }, el("div", { class: "window-bar" }, el("p", { class: "window-title" }, title), el("p", { class: "tool" }, "LimeSurvey")), el("div", { class: "screen" }, picture, mark, cursor), band);
  return {
    node,
    /** A page before one of the steps, with the pointer on the place of that step. */
    step({ file, box: [x, y, w, h] }: Shot, text: string) {
      picture.src = `${FOLDER}/${file}`;
      picture.alt = "";
      mark.hidden = true;
      band.className = "band";
      band.textContent = text;
      Object.assign(cursor.style, { left: `${(x + Math.min(w / 2, 0.25)) * 100}%`, top: `${(y + h / 2) * 100}%` });
      cursor.classList.toggle("on", !calm.matches);
    },
    /** The last page, with what the test looked at, and its verdict. */
    end({ file, box: [x, y, w, h] }: Shot, found: string) {
      picture.src = `${FOLDER}/${file}`;
      picture.alt = `A LimeSurvey page. ${found}`;
      Object.assign(mark.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
      mark.hidden = false;
      cursor.classList.remove("on");
      band.className = `band ${fails ? "fails" : "passes"}`;
      band.textContent = fails ? "✗ Test fails" : "✓ Test passes";
    },
  };
}

export function limeSurvey({ tool, surveys, usd, tried, toTry, bugs }: Replay) {
  const here = pageWindow("With the bug", true);
  const there = pageWindow("Bug fixed", false);
  const stage = el("div", { class: "stage two" }, here.node, el("p", { class: "then" }, "Same steps, with the bug fixed ↓"), there.node);
  const top = el("div", { class: "real-panel" });
  const more = el("div", { class: "real-panel more" });
  const status = el("p", { class: "visually-hidden", role: "status" });
  const tabs = ORDER.map((id) => button(NAMES[id]!, "", () => show(bugs.find((b) => b.id === id)!)));
  /** Each new action takes the next number, so a replay still playing knows it must stop. */
  let turn = 0;

  function end(bug: Bug) {
    here.end(bug.bug.at(-1)!, bug.report.found);
    there.end(bug.fixed.at(-1)!, bug.fixedFound);
    stage.classList.remove("playing");
  }

  function show(bug: Bug) {
    turn++;
    status.textContent = "";
    tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", String(ORDER[i] === bug.id)));
    const { report } = bug;
    const steps = el("ol", { class: "steps" });
    const play = button(`Replay its ${report.test.steps.length} steps`, "first", () => void replay(bug, play, steps));
    top.replaceChildren(el("p", { class: "look" }, LOOK[bug.id]), play);
    more.replaceChildren(
      el("p", {}, el("b", {}, "The agent’s report. "), `“${report.title}.”`),
      el("p", {}, el("b", {}, "The rule. "), REQUIREMENTS.find((r) => r.id === report.requirement)?.text),
      ...(bug.notTried.length ? [el("p", { class: "skipped" }, el("b", {}, "What it skipped here: "), `${bug.notTried.join("; ")}. The code reminded it twice, and it still stopped without trying.`)] : []),
      steps,
    );
    end(bug);
  }

  async function replay(bug: Bug, play: HTMLButtonElement, steps: HTMLElement) {
    const mine = ++turn;
    play.disabled = true;
    play.textContent = "Playing…";
    steps.replaceChildren();
    status.textContent = "";
    // Every picture first, or a slow connection would show a step on the page of the one before.
    await Promise.all([...bug.bug, ...bug.fixed].map(async ({ file }) => {
      const image = new Image();
      image.src = `${FOLDER}/${file}`;
      await image.decode().catch(() => {});
    }));
    if (turn !== mine) return;
    stage.classList.add("playing");
    if (stage.getBoundingClientRect().top < 0 || stage.getBoundingClientRect().top > innerHeight / 2) stage.scrollIntoView({ block: "start" });
    const pause = Math.min(900, Math.round(11_000 / bug.report.test.steps.length));
    for (const [i, step] of bug.report.test.steps.entries()) {
      const text = say(step);
      here.step(bug.bug[i]!, `${i + 1}. ${text}`);
      there.step(bug.fixed[i]!, `${i + 1}. ${text}`);
      steps.append(el("li", {}, text));
      steps.scrollTop = steps.scrollHeight;
      await wait(pause);
      if (turn !== mine) return;
    }
    end(bug);
    status.textContent = "The test fails on the survey with the bug, and passes once it is fixed.";
    play.disabled = false;
    play.textContent = "Play it again";
  }

  const fact = (main: string, ...more: (Node | string)[]) => el("li", {}, el("b", {}, main), " ", ...more);
  const skipped = button("See the one it skipped", "see", () => {
    show(bugs.find((b) => b.notTried.length)!);
    more.querySelector(".skipped")!.scrollIntoView({ block: "center" });
  });
  show(bugs.find((b) => b.id === ORDER[0])!);
  return el(
    "section",
    { class: "real", id: "limesurvey", "aria-labelledby": "real" },
    el("h2", { id: "real" }, "It works on LimeSurvey too"),
    el("p", { class: "lead" }, el("a", { href: "https://www.limesurvey.org" }, "LimeSurvey"), ` is a real, open source survey tool. I rebuilt my fictional survey in it, planted ${bugs.length} bugs, and sent the agent in with Claude Haiku 5.5. Every page you see below is a real LimeSurvey page.`),
    el("ul", { class: "facts" }, fact(`${bugs.length} of ${bugs.length}`, "bugs found"), fact("0", "false alarms"), fact(`$${usd.toFixed(2)}`, `for ${surveys} versions, ${bugs.length} with a bug`), fact(`${tried} of ${toTry}`, "planned checks done. ", skipped)),
    el("div", { class: "tabs", role: "group", "aria-label": "Choose a bug" }, ...tabs),
    el("div", { class: "real-table" }, top, stage, more),
    status,
    el("p", { class: "note" }, `The pages are pictures of ${tool}, taken while the agent’s own tests ran on them again. LimeSurvey is a trademark of LimeSurvey GmbH, which has no part in this project.`),
  );
}

export async function loadReplay(): Promise<Replay> {
  const response = await fetch(`${FOLDER}/replay.json`);
  if (!response.ok) throw new Error(`The LimeSurvey replay: ${response.status}`);
  return (await response.json()) as Replay;
}
