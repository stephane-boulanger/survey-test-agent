// The agent's loop: the model chooses the next tool, code runs it. Code also holds the limits, reruns every reported
// bug, and sends the agent back, twice at most, while a part of the specification has not been tried.

import type Anthropic from "@anthropic-ai/sdk";
import type { OpenSurvey, Step, Used } from "../browser/view.ts";
import { runTest, type BugTest } from "./bug-test.ts";
import { coverage, type Goal } from "./coverage.ts";
import { sentence } from "./expectation.ts";
import type { Model, Params } from "./model.ts";
import { LIMITS } from "./limits.ts";
import { firstMessage, SYSTEM_PROMPT } from "./prompt.ts";
import { INPUTS, MAX_STEPS_PER_CALL, TOOLS, type ToolName } from "./tools.ts";
import { endOf, pageText, Walks } from "./walk.ts";
import { checkable } from "./wording.ts";

const MAX_TOKENS = 16_000;
/** The reply is cut or does not follow the tools' format: it is dropped and asked again. */
const UNUSABLE = new Set(["max_tokens", "schema_enforcement_failed"]);
/** These models can refuse by mistake; the API then answers with another model, in the same call. */
const WITH_FALLBACK = new Set(["claude-sonnet-5-6", "claude-opus-5-6"]);

interface ToolAnswer {
  text: string;
  failed?: boolean;
  /** The test is over. */
  end?: boolean;
}
type Tool = (input: unknown) => Promise<ToolAnswer>;

export interface Bug {
  requirement: string;
  title: string;
  /** Number of the page the agent saw it on. */
  page: number;
  test: BugTest;
  used: Used[];
  /** What the fresh browser showed instead. */
  found: string;
  /** Reported before code first listed what had not been tried. */
  early: boolean;
}

/** What happened, in order, for the report and the demo. */
export type Event =
  | { type: "note"; text: string }
  | { type: "open"; lang: "en" | "fr"; page: number }
  | { type: "play"; steps: Step[]; pages: number[]; error?: string }
  | { type: "report"; requirement: string; title: string; page: number; expectation: string; confirmed: boolean; replaces: number | null; answer: string }
  | { type: "reminder"; missing: string[] }
  | { type: "finish"; summary: string };

export interface RunResult {
  ended: "finished" | "stopped";
  /** Why the run was stopped before the agent finished. */
  reason?: string;
  bugs: Bug[];
  /** Reports the fresh browser did not confirm. Kept for the measures, never shown as bugs. */
  dropped: { requirement: string; title: string; answer: string }[];
  /** Reports sent back before any replay, because they expected words found nowhere. */
  reworded: number;
  tried: Goal[];
  notTried: Goal[];
  events: Event[];
  pages: Walks["pages"];
  modelCalls: number;
  steps: number;
  usd: number;
  seconds: number;
}

export async function testSurvey(open: OpenSurvey, model: Model): Promise<RunResult> {
  const walks = new Walks(open);
  const bugs: Bug[] = [];
  const dropped: RunResult["dropped"] = [];
  const events: Event[] = [];
  let attempts = 0;
  let reworded = 0;
  let retries = 0;
  let reminders = 0;
  let modelCalls = 0;
  let usd = 0;
  let ms = 0;

  const run: Record<ToolName, Tool> = {
    async open_survey(raw) {
      const { language } = INPUTS.open_survey.parse(raw);
      const page = await walks.open(language);
      events.push({ type: "open", lang: language, page: page.number });
      return { text: pageText(page) };
    },

    async play(raw) {
      const { steps } = INPUTS.play.parse(raw);
      if (steps.length > MAX_STEPS_PER_CALL) return { text: `Nothing was done: ${steps.length} steps is more than ${MAX_STEPS_PER_CALL}.`, failed: true };
      if (walks.stepCount + steps.length > LIMITS.steps) return { text: "Nothing was done: this test has used all its steps. Call finish.", failed: true };
      const { pages, error } = await walks.play(steps);
      events.push({ type: "play", steps, pages: pages.map((p) => p.number), ...(error ? { error } : {}) });
      return { text: [...pages.map(pageText), ...(error ? [error] : [])].join("\n\n") || "No step was given.", failed: error !== undefined };
    },

    async report_bug(raw) {
      const { page: number, requirement, title, expectation: reported, replaces } = INPUTS.report_bug.parse(raw);
      const page = walks.pages[number - 1];
      if (!page) return { text: `There is no page ${number}.`, failed: true };
      if (replaces !== null && !bugs[replaces - 1]) return { text: `There is no bug ${replaces} to replace.`, failed: true };
      const claim = checkable(reported, page, walks.pages);
      if ("problem" in claim) {
        reworded++;
        events.push({ type: "report", requirement, title, page: number, expectation: "", confirmed: false, replaces, answer: claim.problem });
        return { text: `Not checked. ${claim.problem}`, failed: true };
      }
      const { expectation } = claim;
      const key = JSON.stringify([requirement, expectation]);
      if (replaces === null && bugs.some((b) => JSON.stringify([b.requirement, b.test.expectation]) === key)) return { text: "This bug is already recorded." };
      if (++attempts > LIMITS.reports) return { text: "This test has used all its reports. Call finish.", failed: true };
      const test: BugTest = { lang: page.lang, steps: page.steps, expectation };
      const result = await runTest(open, test);
      const confirmed = result.outcome === "fails";
      const answer: string =
        result.outcome === "fails"
          ? `Confirmed in a fresh browser. The test ends ${endOf(page)} ${result.found} Recorded as bug ${replaces ?? bugs.length + 1}${replaces === null ? "" : ", in place of the earlier report"}.`
          : result.outcome === "passes"
            ? `Not recorded: in a fresh browser, after the same steps, the page meets this expectation. ${result.found}`
            : `Not recorded: step ${result.step} could not be replayed. ${result.error}`;
      if (result.outcome === "fails") bugs.splice(replaces === null ? bugs.length : replaces - 1, replaces === null ? 0 : 1, { requirement, title, page: number, test, used: result.used, found: result.found, early: reminders === 0 });
      else dropped.push({ requirement, title, answer });
      events.push({ type: "report", requirement, title, page: number, expectation: sentence(expectation), confirmed, replaces, answer });
      return { text: answer };
    },

    async finish(raw) {
      const { summary } = INPUTS.finish.parse(raw);
      const { missing } = coverage(walks.moves, walks.pages);
      if (missing.length && reminders < LIMITS.reminders) {
        reminders++;
        events.push({ type: "reminder", missing: missing.map((g) => g.what) });
        return { text: `Not finished. These have not been tried yet:\n${missing.map((g) => `- ${g.what} (${g.requirements.join(", ")})`).join("\n")}\nTry them, then call finish again.` };
      }
      events.push({ type: "finish", summary });
      return { text: "The test is finished.", end: true };
    },
  };

  const fallback = WITH_FALLBACK.has(model.name);
  const base = {
    model: model.name,
    max_tokens: MAX_TOKENS,
    system: SYSTEM_PROMPT,
    tools: TOOLS as Anthropic.Beta.BetaTool[],
    thinking: { type: "adaptive" as const },
    output_config: { effort: model.effort },
    cache_control: { type: "ephemeral" as const },
    ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  };
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: firstMessage() }];

  const result = (ended: RunResult["ended"], reason?: string): RunResult => {
    const { done, missing } = coverage(walks.moves, walks.pages);
    return { ended, ...(reason ? { reason } : {}), bugs, dropped, reworded, tried: done, notTried: missing, events, pages: walks.pages, modelCalls, steps: walks.stepCount, usd, seconds: Math.round(ms / 100) / 10 };
  };

  try {
    while (modelCalls < LIMITS.modelCalls) {
      modelCalls++;
      const reply = await model.call({ ...base, messages: [...messages] } as Params);
      usd += reply.usd;
      ms += reply.latency_ms;
      if (UNUSABLE.has(reply.stop_reason ?? "") && retries++ < LIMITS.retries) continue;
      if (reply.stop_reason !== "tool_use" && reply.stop_reason !== "end_turn") return result("stopped", `the model stopped with "${reply.stop_reason}"`);
      if (reply.content.length) messages.push({ role: "assistant", content: reply.content as Anthropic.Beta.BetaContentBlockParam[] });

      for (const block of reply.content) if (block.type === "text" && block.text.trim()) events.push({ type: "note", text: block.text.trim() });

      const calls = reply.content.filter((b) => b.type === "tool_use");
      if (!calls.length) {
        messages.push({ role: "user", content: "Go on with the test, or call finish if it is done." });
        continue;
      }
      const answers: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      let end = false;
      for (const call of calls) {
        const answer: ToolAnswer = end ? { text: "The test is already finished.", failed: true } : await runSafely(run, call.name, call.input);
        end ||= answer.end ?? false;
        answers.push({ type: "tool_result", tool_use_id: call.id, content: answer.text, ...(answer.failed ? { is_error: true } : {}) });
      }
      if (end) return result("finished");
      messages.push({ role: "user", content: answers });
    }
    return result("stopped", `the limit of ${LIMITS.modelCalls} model calls was reached`);
  } finally {
    await walks.close();
  }
}

/** A wrong input goes back to the model as an error it can correct. Any other error stops the run. */
async function runSafely(run: Record<string, Tool>, name: string, input: unknown): Promise<ToolAnswer> {
  const tool = Object.hasOwn(run, name) ? run[name] : undefined;
  if (!tool) return { text: `There is no tool named ${name}.`, failed: true };
  try {
    return await tool(input);
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") return { text: `The input is not valid: ${error.message}`, failed: true };
    throw error;
  }
}
