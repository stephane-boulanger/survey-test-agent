// Turns the recorded run into what the demo page plays: real pictures of LimeSurvey, before and after the correction.
//
//   node bank/story.ts    reads bank/runs/claude-haiku-5-5-1.json and writes public/bank

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { PLANTED, SURVEY_WITH_BUGS } from "./bugs.ts";
import { renamed, type Change, type Fix } from "./fix.ts";
import { launch, limeSurvey } from "./limesurvey/browser.ts";
import { publish } from "./limesurvey/server.ts";
import { rowsOf, type Row } from "./limesurvey/survey-file.ts";
import { REQUIREMENTS } from "./spec.ts";
import type { Diff, Shot, Story } from "../site/story-data.ts";
import type { RunResult } from "../src/tester/agent.ts";
import { runTest, type BugTest } from "../src/tester/bug-test.ts";
import { sentence } from "../src/tester/expectation.ts";

interface Run {
  model: string;
  clean: RunResult;
  bugs: RunResult;
  shows: { verdict: string; planted: string[] }[];
  fixes: Fix[];
  rows: Row[];
  usd: number;
}
const run = JSON.parse(readFileSync("bank/runs/claude-haiku-5-5-1.json", "utf8")) as Run;
const FOLDER = "public/bank";
const SIZES = { wide: { width: 720, height: 440 }, phone: { width: 440, height: 408 } };
type Size = keyof typeof SIZES;
const before = rowsOf(SURVEY_WITH_BUGS);
const SIDS = { before: 300980, after: 300990 };
await publish(SIDS.before, before);
await publish(SIDS.after, run.rows);

rmSync(FOLDER, { recursive: true, force: true });
mkdirSync(FOLDER, { recursive: true });
const browser = await launch();
const painter = await browser.newPage();
/** Chromium writes the WebP file itself, which is lighter than PNG. */
const webp = async (png: Buffer) =>
  Buffer.from(
    await painter.evaluate(async (data) => {
      const image = await createImageBitmap(await (await fetch(data)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height);
      canvas.getContext("2d")!.drawImage(image, 0, 0);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/webp", quality: 0.85 })).arrayBuffer());
      return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
    }, `data:image/png;base64,${png.toString("base64")}`),
    "base64",
  );

type Rect = [number, number, number, number];
/** What the test looks at on its last page: the answers, the text it names, or else the question. `at` is the place of an
 * answer in the list, so that the corrected page shows the same one. */
const looksAt = (page: Page, test: BugTest, at: number | null) => {
  const e = test.expectation;
  const text = e.page_should === "show" || e.page_should === "not_show" ? e.text : "";
  return page.evaluate(
    ({ text, kind, at }) => {
      const shown = (e: Element) => e.getClientRects().length > 0;
      const same = (a: string) => a.replace(/\s+/g, " ").trim().toLowerCase();
      const labels = [...document.querySelectorAll("label")].filter((l) => shown(l) && l.control && /radio|checkbox/.test((l.control as HTMLInputElement).type));
      const question = [...document.querySelectorAll(".ls-label-question")].filter(shown);
      const holds = (e: Element) => same(e.textContent ?? "").includes(same(text));
      let all: Element[] = question;
      let place: number | null = null;
      if (kind === "offer" || kind === "have_selected") all = labels;
      else if (kind === "hold_text") all = [...document.querySelectorAll("textarea")].filter(shown);
      else if (at !== null && labels[at]) all = [labels[at]];
      else if (text) {
        const found = [...document.querySelectorAll("body *")].filter((e) => shown(e) && holds(e) && ![...e.children].some((c) => shown(c) && holds(c)));
        if (found.length) all = [found[0]!];
        const label = labels.findIndex((l) => l === all[0] || l.contains(all[0]!));
        if (label >= 0) [all, place] = [[labels[label]!], label];
      }
      if (!all.length) all = [document.querySelector("main") ?? document.body];
      // A message over the page is what the test ends on.
      const message = [...document.querySelectorAll(".modal-content, [role=alertdialog]")].find(shown);
      if (message) all = [message];
      const boxes = all.map((e) => e.getBoundingClientRect());
      const isAnswer = all.some((e) => e.matches("label"));
      const left = Math.max(8, Math.min(...boxes.map((b) => b.left)) - (isAnswer ? 30 : 0));
      const top = Math.min(...boxes.map((b) => b.top));
      return { place, rect: [left, top, Math.max(...boxes.map((b) => b.right)) - left, Math.max(...boxes.map((b) => b.bottom)) - top] as [number, number, number, number] };
    },
    { text, kind: e.page_should, at },
  );
};

/** The same page often comes back: one file for each different picture. */
const files = new Map<string, string>();
function keep(size: Size, picture: Buffer) {
  const key = `${size}${picture.toString("base64")}`;
  const file = files.get(key) ?? `${size}-${String(files.size + 1).padStart(3, "0")}.webp`;
  if (!files.has(key)) writeFileSync(`${FOLDER}/${file}`, picture);
  files.set(key, file);
  return file;
}

async function shoot(sid: number, test: BugTest, name: string, at: number | null, size: Size) {
  const SIZE = SIZES[size];
  const shots: Shot[] = [];
  let place: number | null = null;
  const site = limeSurvey(browser, sid, {
    ...SIZE,
    async onStep(page, element) {
      const rect = async (): Promise<Rect> => {
        if (!element) {
          const found = await looksAt(page, test, at);
          place = found.place;
          return found.rect;
        }
        return element.evaluate((e) => {
          const { left, top, width, height } = e.getBoundingClientRect();
          return [left, top, width, height] as [number, number, number, number];
        });
      };
      const [, first, , tall] = await rect();
      const bottom = first + tall;
      // Answers mean little without their question: show both when the picture is tall enough.
      const [question, bar] = await page.evaluate(
        ([a, b]) => {
          const around = [...document.querySelectorAll(".question-container")].find((e) => e.getBoundingClientRect().top <= a! && e.getBoundingClientRect().bottom >= b!);
          // LimeSurvey keeps a bar at the top of the window, over the page.
          const over = [...document.querySelectorAll("body *")].filter((e) => ["fixed", "sticky"].includes(getComputedStyle(e).position) && e.getBoundingClientRect().top <= 0 && e.getBoundingClientRect().height < 100);
          return [around?.querySelector(".ls-label-question")?.getBoundingClientRect().top ?? a!, Math.max(0, ...over.map((e) => e.getBoundingClientRect().bottom))] as const;
        },
        [first, bottom],
      );
      const top = bar + bottom - question + 12 <= SIZE.height ? Math.min(first, question) : first;
      if (top < 0 || bottom > SIZE.height) await page.evaluate((y) => scrollBy({ top: y, behavior: "instant" }), Math.min(top - bar - 4, bottom - SIZE.height + 24));
      const [x, y, w, h] = await rect();
      const file = keep(size, await webp(await page.screenshot()));
      shots.push({ file, box: [x / SIZE.width, y / SIZE.height, w / SIZE.width, h / SIZE.height].map((n) => Math.round(Math.min(1, Math.max(0, n)) * 1e4) / 1e4) as Rect });
    },
  });
  const result = await runTest(site.open, test);
  if (result.outcome === "cannot_run") throw new Error(`${name}: step ${result.step}: ${result.error}`);
  return { shots, place, outcome: result.outcome, found: result.found };
}

const LANGUAGE = { en: "English", fr: "French" } as Record<string, string>;
const COLUMN: Record<string, string> = { text: "Text", help: "Help", relevance: "Asked when", mandatory: "Required", maximum_chars: "Longest text", exclude_all_others: "Answer that clears the others", em_validation_q: "Valid when", em_validation_q_tip: "Error message" };
/** A setting in words when it is one of the usual ones, or as it is written in the file. */
function plain(column: string, value: string) {
  if (column === "mandatory") return value === "Y" ? "Yes" : "No";
  if (column !== "relevance") return value;
  if (value === "1") return "Always";
  const parts = value.split(" or ").map((part) => /^(\w+)\.NAOK == "(\w+)"$/.exec(part));
  const name = parts[0]?.[1];
  if (parts.some((p) => !p || p[1] !== name)) return value;
  return `The answer to “${name!}” is ${parts.map((p) => p![2]).join(", ")}`;
}
/** What a change does to the file, as a line before and a line after. */
function diffOf(rows: Row[], change: Change): Diff {
  const text = (name: string) => rows.find((r) => r.class === "Q" && r.name === name && r.language === "en")?.text ?? name;
  const answers = (name: string) => {
    const at = rows.findIndex((r) => r.class === "Q" && r.name === name && r.language === "en");
    const end = rows.findIndex((r, i) => i > at && r.class !== "A" && r.class !== "SQ");
    return rows.slice(at + 1, end);
  };
  if (change.do === "set") {
    const row = rows[change.row - 1]!;
    const owner = row.class === "A" || row.class === "SQ" ? rows.slice(0, change.row).findLast((r) => r.class === "Q")!.name! : row.name!;
    const forAll = !["text", "help", "em_validation_q_tip"].includes(change.column);
    return { where: row.class === "SL" ? "Thank-you page" : text(owner), what: `${row.class === "Q" || row.class === "SL" ? COLUMN[change.column]! : "Answer"}${forAll ? "" : `, in ${LANGUAGE[row.language!]}`}`, before: plain(change.column, change.from), after: plain(change.column, change.to) };
  }
  const now = answers(change.question);
  if (change.do === "order_answers") return { where: text(change.question), what: "Order of the answers", before: now.map((r) => r.text).join(" · "), after: change.names.map((n) => now.find((r) => r.name === n)!.text).join(" · ") };
  return { where: text(change.question), what: "New answer", before: "", after: `${change.text_en} / ${change.text_fr}` };
}

const bugs: Story["bugs"] = [];
let rows = before;
const { apply } = await import("./fix.ts");
for (const [i, bug] of run.bugs.bugs.entries()) {
  const fix = run.fixes[i]!;
  const good = fix.attempts.at(-1)!;
  const play = async (size: Size) => {
    const was = await shoot(SIDS.before, bug.test, `bug ${i + 1}`, null, size);
    const now = await shoot(SIDS.after, renamed(bug.test, before, run.rows), `bug ${i + 1}, corrected`, was.place, size);
    if (was.outcome !== "fails" || (fix.fixed && now.outcome !== "passes")) throw new Error(`${bug.title}: ${was.outcome} then ${now.outcome}.`);
    return { was, now };
  };
  const [wide, phone] = [await play("wide"), await play("phone")];
  bugs.push({
    requirement: bug.requirement,
    rule: REQUIREMENTS.find((r) => r.id === bug.requirement)!.text,
    title: bug.title,
    lang: bug.test.lang,
    steps: bug.test.steps,
    expects: sentence(bug.test.expectation),
    found: wide.was.found,
    missing: bug.test.expectation.page_should === "show" ? bug.test.expectation.text : null,
    before: { wide: wide.was.shots, phone: phone.was.shots },
    after: { wide: wide.now.shots, phone: phone.now.shots },
    fixed: fix.fixed,
    explanation: good.proposal?.explanation ?? "",
    // A setting holds for both languages: changed in both rows, it is one change.
    diffs: fix.fixed ? [...new Map(good.proposal!.changes.map((c) => diffOf(rows, c)).map((d) => [JSON.stringify(d), d])).values()] : [],
    rejected: fix.attempts.filter((a) => a.outcome !== "fixed").map((a) => a.outcome),
    passing: fix.passing,
  });
  if (fix.fixed) rows = apply(rows, good.proposal!.changes);
}
await browser.close();
if (JSON.stringify(rows) !== JSON.stringify(run.rows)) throw new Error("The corrections do not lead to the corrected file.");

const both = [run.clean, run.bugs];
const seconds = both.reduce((sum, r) => sum + r.seconds, 0) + run.fixes.reduce((sum, f) => sum + f.seconds, 0);
const tried = both.reduce((sum, r) => sum + r.tried.length, 0);
const story: Story = {
  model: run.model,
  rules: REQUIREMENTS.length,
  planted: PLANTED.length,
  found: new Set(run.shows.flatMap((s) => s.planted)).size,
  falseAlarms: run.clean.bugs.length + run.shows.filter((s) => s.verdict !== "planted").length,
  pages: run.bugs.pages.length,
  tried,
  toTry: tried + both.reduce((sum, r) => sum + r.notTried.length, 0),
  usd: run.usd,
  seconds,
  bugs,
};
writeFileSync(`${FOLDER}/story.json`, `${JSON.stringify(story)}\n`);
console.log(`${bugs.length} bugs, ${files.size} pictures in ${FOLDER}`);
