import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { expect, test } from "vitest";
import { isEmail } from "../src/survey/engine.ts";
import { billed, Budget, costOf, live, recorded, recordingPath, replayed, type Params } from "../src/tester/model.ts";
import { TOOLS } from "../src/tester/tools.ts";
import { scripted } from "./fake-model.ts";

const params = (text: string) => ({ model: "claude-haiku-5-5", max_tokens: 1000, messages: [{ role: "user", content: text }] }) as Params;
const folder = () => mkdtempSync(join(tmpdir(), "recordings-"));

test("a recording replays the same requests, and refuses any other", async () => {
  const dir = folder();
  const recorder = recorded(scripted(["one", "two"]), dir, "clean", "2026-12-22T00:00:00Z");
  await recorder.call(params("a"));
  expect(existsSync(recordingPath(dir, "claude-haiku-5-5", "clean"))).toBe(false);
  await recorder.call(params("b"));
  recorder.done();

  const replay = replayed(dir, "claude-haiku-5-5", "clean");
  expect((await replay.call(params("a"))).content[0]).toMatchObject({ text: "one" });
  expect(() => replay.done()).toThrow("used 1 of the 2 calls");
  await expect(replay.call(params("changed"))).rejects.toThrow("recorded for another request");
  await expect(replay.call(params("c"))).rejects.toThrow("has only 2 calls");
  expect(() => replayed(dir, "claude-haiku-5-5", "menus")).toThrow("No recording");
});

test("a run cut half way goes on without paying twice", async () => {
  const dir = folder();
  await recorded(scripted(["one", "two"]), dir, "clean", "2026-12-22T00:00:00Z").call(params("a"));

  const model = scripted(["two"]);
  const again = recorded(model, dir, "clean", "2026-12-22T01:00:00Z", true);
  expect((await again.call(params("a"))).content[0]).toMatchObject({ text: "one" });
  expect(model.seen).toHaveLength(0);
  expect((await again.call(params("b"))).content[0]).toMatchObject({ text: "two" });
  expect(model.seen).toHaveLength(1);
  again.done();
  const replay = replayed(dir, "claude-haiku-5-5", "clean");
  await replay.call(params("a"));
  await replay.call(params("b"));
  expect(() => replay.done()).not.toThrow();

  await recorded(scripted(["one"]), dir, "menus", "2026-12-22T00:00:00Z").call(params("a"));
  await expect(recorded(scripted(["x"]), dir, "menus", "2026-12-22T00:00:00Z", true).call(params("changed"))).rejects.toThrow("without --resume");
});

test("a call that could go over the budget is refused before it is sent", () => {
  const budget = new Budget(0.001);
  const { settle } = budget.hold("claude-haiku-5-5", params("short"));
  expect(() => budget.hold("claude-haiku-5-5", params("short"))).toThrow("Budget reached");
  settle(0.0001);
  expect(budget.spent).toBeCloseTo(0.0001);
  expect(() => budget.hold("claude-haiku-5-5", params("short"))).not.toThrow();
  expect(() => new Budget(0.001).hold("claude-sonnet-5-6", params("short"))).toThrow("Budget reached");
});

test("the budget keeps the price of a fallback aside, and counts a call that got no answer", async () => {
  const alone = new Budget(1).hold("claude-sonnet-5-6", params("short")).worst;
  const withFallback = new Budget(1).hold("claude-sonnet-5-6", { ...params("short"), fallbacks: "default" } as Params).worst;
  expect(withFallback).toBeCloseTo(3 * alone);

  const failing = (error: Error) => ({ beta: { messages: { create: () => Promise.reject(error) } } }) as unknown as Anthropic;
  const spentAfter = async (error: Error) => {
    const budget = new Budget(1);
    await expect(live("claude-sonnet-5-6", "medium", budget, failing(error)).call(params("short"))).rejects.toThrow();
    return budget.spent;
  };
  expect(await spentAfter(new Anthropic.APIConnectionError({ message: "cut" }))).toBeCloseTo(alone);
  expect(await spentAfter(new Anthropic.BadRequestError(400, {}, "refused", new Headers()))).toBe(0);
});

test("costs follow the price list, the long prompts of Haiku and every attempt of a call", () => {
  const million = { input: 1e6, output: 0, cache_read: 0, cache_write: 0 };
  expect(costOf("claude-haiku-5-5", { ...million, input: 1e5 })).toBeCloseTo(0.01);
  expect(costOf("claude-haiku-5-5", million)).toBeCloseTo(0.5);
  expect(costOf("claude-sonnet-5-6", { input: 0, output: 1e6, cache_read: 1e6, cache_write: 1e6 })).toBeCloseTo(12.6);
  expect(costOf("a-model-not-listed", million)).toBeCloseTo(4);
  const attempt = (model: string | null) => ({ type: "message", model, input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
  const usage = { ...attempt(null), iterations: [attempt("claude-sonnet-5-6"), attempt("claude-sonnet-5-5")] };
  expect(billed({ model: "claude-sonnet-5-5", usage })).toEqual({ usage: { input: 2000, output: 2000, cache_read: 0, cache_write: 0 }, usd: expect.closeTo(0.024) });
});

test("the tools use only what strict tools accept", () => {
  const seen = JSON.stringify(TOOLS);
  for (const keyword of ["minimum", "maximum", "$schema", "oneOf", "minLength", "maxItems"]) expect(seen).not.toContain(`"${keyword}"`);
  expect(TOOLS.every((t) => t.strict && t.input_schema.type === "object")).toBe(true);
});

test("email addresses", () => {
  for (const good of ["guest@example.com", "first.last+night@mail.example.co", " guest@example.com "]) expect(isEmail(good), good).toBe(true);
  for (const bad of ["", "nobody", "a@b", "john@example..com", "john..doe@example.com", ".john@example.com", "john@-example.com", "john@example.com.", "john@example.c0", "john@exa_mple.com", "<john>@example.com", "a b@example.com"]) expect(isEmail(bad), bad).toBe(false);
});
