// The whole story in one play: the agent takes the bank survey in LimeSurvey, proves a bug, proposes a correction, and
// the same test runs again. Everything comes from a recorded run: no server, no key.

import { button, el } from "../src/dom.ts";
import type { Step } from "../src/browser/view.ts";
import type { Shot, Story, StoryBug } from "./story-data.ts";

const FOLDER = "bank";
const NAMES: Record<string, string> = { "claude-haiku-5-5": "Claude Haiku 5.5", "claude-sonnet-5-6": "Claude Sonnet 5.6" };
const CHAPTERS = ["Takes the survey", "Finds a bug", "Proves it", "Corrects it", "Tests again"];
const phone = matchMedia("(max-width: 760px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const say = (step: Step) => (step.do === "write" ? `Writes “${step.text.length > 40 ? `${step.text.slice(0, 40)}…` : step.text}”` : step.do === "press" ? `Presses ${step.target}` : `Chooses ${step.target}`);
const clock = (seconds: number) => (seconds < 60 ? `${Math.round(seconds)} s` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`);

class Left extends Error {}

/** Time that can be paused. Waiting stops with an error when the visitor goes elsewhere. */
function timer() {
  let paused = false;
  let turn = 0;
  return {
    get paused() {
      return paused;
    },
    pause: (on: boolean) => void (paused = on),
    /** A new play: whatever was still waiting stops. */
    restart() {
      paused = false;
      const mine = ++turn;
      return async (ms: number) => {
        for (let left = ms; left > 0 || paused; ) {
          await new Promise((done) => setTimeout(done, 50));
          if (turn !== mine) throw new Left();
          if (!paused) left -= 50;
        }
      };
    },
  };
}

function screen() {
  const picture = el("img", { width: "360", height: "540", alt: "" });
  const mark = el("span", { class: "mark", "aria-hidden": "true" });
  const cursor = el("span", { class: "cursor", "aria-hidden": "true" });
  const title = el("p", { class: "window-title" });
  const band = el("p", { class: "band" });
  const note = el("p", { class: "note", hidden: "" });
  const sheet = el("div", { class: "sheet" }, picture, mark, cursor);
  /** A phone shows part of the page only: the part that matters. */
  const PART = 250 / 540;
  const aim = ([, y, , h]: Shot["box"]) => sheet.style.setProperty("--shift", `${-100 * Math.max(0, Math.min(1 - PART, y - 0.02, y + h / 2 - PART / 2))}%`);
  const node = el("div", { class: "window" }, el("div", { class: "window-bar" }, title, el("p", { class: "tool" }, "LimeSurvey")), el("div", { class: "screen" }, sheet, note), band);
  const place = (target: HTMLElement, [x, y, w, h]: Shot["box"]) => Object.assign(target.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
  return {
    node,
    page(name: string, shot: Shot, text: string, pointer = true) {
      title.textContent = name;
      picture.src = `${FOLDER}/${shot.file}`;
      picture.alt = "";
      aim(shot.box);
      mark.hidden = true;
      note.hidden = true;
      const [x, y, w, h] = shot.box;
      Object.assign(cursor.style, { left: `${(x + Math.min(w / 2, 0.25)) * 100}%`, top: `${(y + h / 2) * 100}%` });
      cursor.classList.toggle("on", pointer && !calm.matches);
      band.className = "band";
      band.textContent = text;
    },
    /** The page where a test ends, with what it looked at. */
    end(name: string, shot: Shot, verdict: "fails" | "passes" | null, found: string, missing: string | null = null) {
      title.textContent = name;
      picture.src = `${FOLDER}/${shot.file}`;
      picture.alt = `A LimeSurvey page. ${found}`;
      place(mark, shot.box);
      aim(shot.box);
      mark.className = `mark ${verdict === "passes" ? "good" : ""}`;
      mark.hidden = false;
      cursor.classList.remove("on");
      band.className = `band ${verdict ?? ""}`;
      band.textContent = verdict === "fails" ? "✗ Test fails" : verdict === "passes" ? "✓ Same test passes" : "";
      note.textContent = missing ? `Skipped: “${missing}”` : "";
      note.hidden = !missing;
    },
  };
}

const preload = (shots: Shot[]) =>
  Promise.all(
    shots.map(async ({ file }) => {
      const image = new Image();
      image.src = `${FOLDER}/${file}`;
      await image.decode().catch(() => {});
    }),
  );

/** A long line that changes in one place is shown around that place only. */
export function around(before: string, after: string): [string, string] {
  if (Math.max(before.length, after.length) < 90 || !before || !after) return [before, after];
  let start = 0;
  while (start < Math.min(before.length, after.length) && before[start] === after[start]) start++;
  let end = 0;
  while (end < Math.min(before.length, after.length) - start && before.at(-1 - end) === after.at(-1 - end)) end++;
  const from = Math.max(0, start - 30);
  const cut = (text: string) => `${from ? "…" : ""}${text.slice(from, text.length - Math.max(0, end - 30))}${end > 30 ? "…" : ""}`;
  return [cut(before), cut(after)];
}

function diff({ where, what, before, after }: StoryBug["diffs"][number]) {
  const [was, now] = around(before, after);
  return el("div", { class: "diff" }, el("p", { class: "where" }, el("b", {}, where), ` ${what}`), was ? el("p", { class: "was" }, el("span", { class: "visually-hidden" }, "Before: "), was) : null, el("p", { class: "now" }, el("span", { class: "visually-hidden" }, "After: "), now));
}

export function storyPlayer(story: Story) {
  const { bugs } = story;
  const time = timer();
  const view = screen();
  const card = el("div", { class: "card" });
  const controls = el("div", { class: "actions" });
  const table = el("div", { class: "story-table" }, el("div", { class: "side" }, card, controls), view.node);
  const status = el("p", { class: "visually-hidden", role: "status" });
  const chapters = CHAPTERS.map((name) => el("li", {}, name));
  const count = el("p", { class: "count" });
  const head = el("div", { class: "story-head" }, el("ol", { class: "chapters", "aria-label": "Steps" }, ...chapters), count);
  const model = NAMES[story.model] ?? story.model;

  const chapter = (at: number) => chapters.forEach((c, i) => (i === at ? c.setAttribute("aria-current", "step") : c.removeAttribute("aria-current")));
  const show = (title: string, ...content: (Node | null)[]) => {
    card.replaceChildren(el("h2", {}, title), ...content.filter((c) => c !== null));
    status.textContent = title;
  };

  /** While it plays, a phone shows the story and nothing else. */
  const playing = (on: boolean) => document.body.classList.toggle("playing", on);

  function poster() {
    table.classList.add("poster");
    chapter(-1);
    count.textContent = "";
    view.page("Customer survey", bugs[0]!.after.at(-1)!, "", false);
    show("One agent, from the first click to the fix", el("p", {}, `It gets ${story.rules} written rules and the survey. Nobody tells it that ${story.planted} bugs were planted there.`), el("p", {}, "You will see each bug, the test that proves it, the correction, and the same test again."));
    controls.replaceChildren(button("▶ Watch the whole story", "first", () => void play()));
  }

  function summary() {
    playing(false);
    if (phone.matches) table.scrollIntoView({ block: "start", behavior: "instant" });
    chapter(-1);
    count.textContent = "";
    const last = bugs.at(-1)!;
    const fixed = bugs.filter((b) => b.fixed).length;
    view.end("Survey, corrected", last.after.at(-1)!, last.fixed ? "passes" : null, last.found);
    const fact = (main: string, text: string) => el("li", {}, el("b", {}, main), ` ${text}`);
    show(
      story.mockup ? "The result of the real run will be here" : `${story.found} of ${story.planted} bugs found, ${fixed} corrected`,
      el(
        "ul",
        { class: "sums" },
        // The words of a mockup were written by hand: it has no result to show.
        fact(story.mockup ? "–" : `${bugs[0]!.passing.before} → ${last.passing.after}`, `of ${last.passing.of} tests pass`),
        fact(story.mockup ? "–" : String(story.falseAlarms), `false alarm${story.falseAlarms === 1 ? "" : "s"}`),
        fact(story.mockup ? "–" : `${story.tried} of ${story.toTry}`, "planned checks done"),
        fact(story.mockup ? "–" : `$${story.usd.toFixed(2)}`, story.mockup ? "cost and time" : `and ${clock(story.seconds)} of ${model}`),
      ),
      el("ol", { class: "list" }, ...bugs.map((b) => el("li", {}, el("b", {}, b.title), el("span", {}, b.fixed ? b.explanation : "Not corrected.")))),
    );
    controls.replaceChildren(button("↻ Watch again", "first", () => void play()));
  }

  async function play() {
    const wait = time.restart();
    table.classList.remove("poster");
    playing(true);
    const pause = button("Pause", "second", () => {
      time.pause(!time.paused);
      pause.textContent = time.paused ? "Go on" : "Pause";
    });
    controls.replaceChildren(
      pause,
      button("Skip to the result", "plain", () => {
        time.restart();
        summary();
      }),
    );
    pause.focus({ preventScroll: true });
    if (phone.matches) scrollTo({ top: 0, behavior: "instant" });
    try {
      for (const [i, bug] of bugs.entries()) {
        await preload([...bug.before, ...bug.after]);
        await scene(bug, i, wait);
      }
      summary();
    } catch (error) {
      if (!(error instanceof Left)) throw error;
    }
  }

  async function scene(bug: StoryBug, at: number, wait: (ms: number) => Promise<void>) {
    const first = at === 0;
    const steps = bug.steps;
    count.textContent = `${story.mockup ? "Mockup · " : ""}Bug ${at + 1} of ${bugs.length}`;
    chapter(0);
    const name = `Customer survey${bug.lang === "fr" ? ", in French" : ""}`;
    show("The agent takes the survey", el("p", {}, first ? "It answers like a customer would, and compares every page with the rules." : bug.lang === "fr" ? "Now in French." : "It goes on, with other answers."));
    for (const [n, step] of steps.entries()) {
      view.page(name, bug.before[n]!, say(step));
      await wait(Math.min(first ? 1100 : 700, 5000 / steps.length));
    }
    const today = el("p", {}, el("b", {}, "Today: "), bug.found);
    const said = el("p", { class: "said" }, bug.title);
    if (first) {
      chapter(1);
      view.end(name, bug.before.at(-1)!, null, bug.found, bug.missing);
      show("It finds a bug", said, el("p", { class: "rule" }, el("b", {}, "The rule. "), bug.rule));
      await wait(5500);
    }
    chapter(2);
    view.end(name, bug.before.at(-1)!, "fails", bug.found, bug.missing);
    if (first) show("It writes a test, and code runs it", el("p", {}, `${steps.length === 1 ? "One step" : `${steps.length} steps`} from the first page, in a fresh browser. Then:`), el("p", { class: "expects" }, bug.expects), today);
    else show("Another bug, and the test that proves it", said, el("p", { class: "expects" }, bug.expects), today);
    await wait(first ? 5000 : 4500);
    chapter(3);
    if (!bug.fixed) {
      show("It could not correct this one", el("p", {}, "Every proposal was sent back by the tests."));
      await wait(4000);
      return;
    }
    show("It corrects the survey file", ...bug.rejected.map((why) => el("p", { class: "sent-back" }, `A first proposal was sent back: ${why === "broke something" ? "it broke another test" : why}.`)), el("p", { class: "said" }, `“${bug.explanation}”`), ...bug.diffs.map(diff));
    await wait(first ? 6000 : 4200);
    chapter(4);
    show("Same test, on the corrected survey", el("p", {}, "The correction is now in LimeSurvey. Code runs the same steps again."));
    for (const [n, step] of steps.entries()) {
      view.page("Survey, corrected", bug.after[n]!, say(step));
      await wait(Math.min(350, 2000 / steps.length));
    }
    view.end("Survey, corrected", bug.after.at(-1)!, "passes", "");
    const { before, after, of } = bug.passing;
    show("It passes, and nothing else broke", el("p", {}, `The whole series runs again: ${of} tests written from the rules before any bug was planted. This bug had made ${after - before === 1 ? "one" : after - before} of them fail.`), el("p", { class: "series" }, el("b", {}, `${before} → ${after}`), ` of ${of} pass`), el("progress", { max: String(of), value: String(after), "aria-label": "Tests that pass" }));
    await wait(first ? 4000 : 2400);
  }

  poster();
  return el(
    "section",
    { class: "story", "aria-label": "The whole story" },
    story.mockup ? el("p", { class: "mockup", role: "note" }, el("b", {}, "Mockup."), " The LimeSurvey pages and the tests are real. The agent’s words and corrections were written by hand, and will be replaced by a recorded run.") : null,
    head,
    table,
    status,
  );
}

async function start() {
  const response = await fetch(`${FOLDER}/story.json`);
  if (!response.ok) throw new Error(String(response.status));
  const story = (await response.json()) as Story;
  document.querySelector("#story")!.replaceChildren(
    el(
      "div",
      { class: "night" },
      el("div", { class: "hero" }, el("h1", {}, "It finds the bug, fixes it, and tests again"), el("p", {}, "An AI agent checks the customer survey of an online bank before it goes out. The survey runs in LimeSurvey, a real survey tool. Norvane Bank is fictional.")),
      storyPlayer(story),
    ),
  );
}
start().catch(() => document.querySelector("#story")!.replaceChildren(el("p", { class: "broken", role: "alert" }, "The story could not load.")));
