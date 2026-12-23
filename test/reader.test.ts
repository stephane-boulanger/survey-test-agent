import { expect, test } from "vitest";
import { surveySite } from "../src/browser/playwright.ts";
import { useSurvey } from "./browser.ts";

const survey = useSurvey();

/** What survey tools do and the fictional survey does not: transparent controls behind a drawn label, a window over the
 * page, a locked answer. */
const PAGE = `<!doctype html>
<style>.drawn { opacity: 0; position: absolute } #over:not([hidden]) { position: fixed; inset: 0; background: white }</style>
<p>Which train did you take?</p>
<p><input class="drawn" type="radio" name="t" id="a"><label for="a">Night train</label></p>
<p><input class="drawn" type="radio" name="t" id="b" disabled><label for="b">Day train</label></p>
<p><input class="drawn" type="radio" name="t" id="c"><label for="c" hidden>Hidden train</label></p>
<button onclick="document.getElementById('over').hidden = false">Next</button>
<div id="over" role="dialog" aria-modal="true" hidden>
  <p>One answer is missing.</p>
  <button aria-label="Close" onclick="this.parentElement.hidden = true">×</button>
  <button onclick="this.parentElement.hidden = true">Close</button>
</div>`;

const BOXES = `<!doctype html>
<style>.drawn { opacity: 0; position: absolute }</style>
<p>Which services did you use?</p>
<p><input class="drawn" type="checkbox" id="a"><label for="a">Shower</label></p>
<p><input class="drawn" type="checkbox" id="b"><label for="b" onclick="event.preventDefault()">Bike space</label></p>`;

const CHOICE = `<!doctype html>
<div role="dialog" aria-modal="true"><p>Which one?</p><button>Select</button><button>Select</button></div>`;

const open = (page = PAGE) => surveySite(survey.browser, page, "page").open("en");
const radio = (name: string, selected: boolean) => ({ kind: "control", role: "radio", name, selected });

test("reads a transparent radio button once, under its visible label, and chooses it", async () => {
  const session = await open();
  expect((await session.read()).lines).toEqual([
    { kind: "text", text: "Which train did you take?" },
    radio("Night train", false),
    radio("Day train", false),
    { kind: "control", role: "button", name: "Next" },
  ]);
  expect(await session.perform({ do: "choose", target: "Night train" })).toMatchObject({ ok: true, role: "radio" });
  expect((await session.read()).lines).toContainEqual(radio("Night train", true));
  await session.close();
});

test("refuses a locked answer, and one that nobody can see", async () => {
  const session = await open();
  expect(await session.perform({ do: "choose", target: "Day train" })).toMatchObject({ ok: false, error: '"Day train" is greyed out on this page: it cannot be used now.' });
  expect(await session.perform({ do: "choose", target: "Hidden train" })).toMatchObject({ ok: false, error: 'No answer is named "Hidden train". Answers here: Night train, Day train.' });
  await session.close();
});

test("lets nothing be used behind a window that covers the page, until it is closed", async () => {
  const session = await open();
  await session.perform({ do: "press", target: "Next" });
  expect((await session.read()).lines).toContainEqual({ kind: "text", text: "One answer is missing." });
  expect(await session.perform({ do: "choose", target: "Night train" })).toMatchObject({ ok: false, error: "A message covers the page. Press one of its buttons first: Close." });
  expect(await session.perform({ do: "press", target: "Close" })).toMatchObject({ ok: true });
  expect(await session.perform({ do: "choose", target: "Night train" })).toMatchObject({ ok: true });
  await session.close();
});

test("ticks and clears a transparent checkbox, and says when a click changed nothing", async () => {
  const session = await open(BOXES);
  const boxes = async () => (await session.read()).lines.flatMap((l) => (l.kind === "control" && l.role === "checkbox" ? [`${l.name}: ${l.selected}`] : []));
  expect(await session.perform({ do: "choose", target: "Shower" })).toMatchObject({ ok: true, role: "checkbox" });
  expect(await boxes()).toEqual(["Shower: true", "Bike space: false"]);
  expect(await session.perform({ do: "choose", target: "Shower" })).toMatchObject({ ok: true });
  expect(await boxes()).toEqual(["Shower: false", "Bike space: false"]);
  expect(await session.perform({ do: "choose", target: "Bike space" })).toMatchObject({ ok: false, error: 'The page did not let a passenger choose "Bike space".' });
  await session.close();
});

test("does not pick between two buttons of a window with the same name, unless both close it", async () => {
  const session = await open(CHOICE);
  expect(await session.perform({ do: "press", target: "Select" })).toMatchObject({ ok: false, error: 'Several buttons are named "Select". Buttons here: Select, Select.' });
  await session.close();
});
