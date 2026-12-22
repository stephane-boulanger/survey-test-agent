// Access to the model: live, recorded, or replayed from a recording. A replay needs no key and no network. The browser
// still runs for real, so a change in the survey, the tools or the prompt no longer matches the recording and says so.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import Anthropic from "@anthropic-ai/sdk";

export type Params = Anthropic.Beta.MessageCreateParamsNonStreaming;
export type Effort = "low" | "medium" | "high";

export interface Usage {
  input: number;
  output: number;
  cache_read: number;
  cache_write: number;
}
export interface Reply {
  stop_reason: string | null;
  content: Anthropic.Beta.BetaContentBlock[];
  /** Every attempt of the call added up, a refused one included. */
  usage: Usage;
  usd: number;
  served_by: string;
  latency_ms: number;
}
export interface Model {
  readonly name: string;
  readonly effort: Effort;
  call(params: Params): Promise<Reply>;
}

interface Price {
  input: number;
  output: number;
  cache_read: number;
}
/** USD per million tokens, published prices as of 2026-12-10. A cache write costs 1.25 times the input price. */
export const PRICES: Record<string, Price> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cache_read: 0.01 },
  "claude-sonnet-5-6": { input: 2, output: 10, cache_read: 0.1 },
  "claude-sonnet-5-5": { input: 2, output: 10, cache_read: 0.1 },
  "claude-sonnet-5": { input: 2, output: 10, cache_read: 0.2 },
  "claude-opus-5-6": { input: 4, output: 20, cache_read: 0.2 },
};
/** Claude Haiku 5.5 costs five times more per token once a prompt is longer than this. */
const HAIKU_LONG_PROMPT = 100_000;

/** A model missing from the table (a fallback can serve one) is counted at the highest price, so a cost is never too low. */
export function costOf(model: string, usage: Usage): number {
  const price = PRICES[model] ?? PRICES["claude-opus-5-6"]!;
  const factor = model === "claude-haiku-5-5" && usage.input + usage.cache_read + usage.cache_write > HAIKU_LONG_PROMPT ? 5 : 1;
  return (factor * (usage.input * price.input + usage.output * price.output + usage.cache_read * price.cache_read + usage.cache_write * price.input * 1.25)) / 1e6;
}

/** A spending limit shared by every run of a session. A call that could go over it is not sent. A call cut by the
 * network is counted at its highest price, but the SDK may have sent it up to three times. */
export class Budget {
  spent = 0;
  private held = 0;
  readonly limit: number;
  constructor(limit: number) {
    this.limit = limit;
  }
  /** Keeps the highest price the call can reach, and returns it with the way to replace it with the real one. */
  hold(model: string, params: Params): { worst: number; settle: (real: number) => void } {
    // Two characters per token is more tokens than any real text here: the estimate stays above the bill.
    const input = Math.ceil(JSON.stringify([params.system, params.tools, params.messages]).length / 2);
    const usage = { input: 0, cache_read: 0, cache_write: input, output: params.max_tokens };
    // A refused call can be answered by a fallback, and both attempts are billed.
    const worst = costOf(model, usage) + ("fallbacks" in params ? costOf("any fallback", usage) : 0);
    if (this.spent + this.held + worst > this.limit) throw new Error(`Budget reached: $${this.spent.toFixed(2)} spent of $${this.limit.toFixed(2)}, and the next call could cost $${worst.toFixed(2)}.`);
    this.held += worst;
    return {
      worst,
      settle: (real) => {
        this.held -= worst;
        this.spent += real;
      },
    };
  }
}

interface Counts {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  model?: string | null;
}

/** A call can be refused by one model and answered by another. Each attempt is billed at its own model's price. */
export function billed(message: { model: string; usage: Counts & { iterations?: unknown } }): { usage: Usage; usd: number } {
  const attempts = Array.isArray(message.usage.iterations) && message.usage.iterations.length ? (message.usage.iterations as Counts[]) : [message.usage];
  const usage: Usage = { input: 0, output: 0, cache_read: 0, cache_write: 0 };
  let usd = 0;
  for (const a of attempts) {
    const part = { input: a.input_tokens, output: a.output_tokens, cache_read: a.cache_read_input_tokens ?? 0, cache_write: a.cache_creation_input_tokens ?? 0 };
    for (const key of Object.keys(usage) as (keyof Usage)[]) usage[key] += part[key];
    usd += costOf(a.model ?? message.model, part);
  }
  return { usage, usd };
}

export const live = (name: string, effort: Effort, budget: Budget, client = new Anthropic()): Model => ({
  name,
  effort,
  async call(params) {
    const { worst, settle } = budget.hold(name, params);
    const started = performance.now();
    try {
      const message = await client.beta.messages.create(params);
      const { usage, usd } = billed(message);
      settle(usd);
      return { stop_reason: message.stop_reason, content: message.content, usage, usd, served_by: message.model, latency_ms: Math.round(performance.now() - started) };
    } catch (error) {
      // An answer with an error status is not billed. Without an answer, nobody knows: the highest price is counted.
      settle(error instanceof Anthropic.APIError && error.status ? 0 : worst);
      throw error;
    }
  },
});

export interface Recording {
  scenario: string;
  model: string;
  effort: Effort;
  recorded_at: string;
  calls: { request: string; reply: Reply }[];
}

const fingerprint = (params: Params) => createHash("sha256").update(JSON.stringify(params)).digest("hex").slice(0, 32);
export const recordingPath = (dir: string, model: string, scenario: string) => `${dir}/${model}/${scenario}.json`;

/** Keeps every reply on disk as it arrives. The file takes its final name only when the run is over, so a run cut half
 * way is never taken for a recording, and what it cost stays readable. With `resume`, a run cut half way goes on: the
 * calls already paid for are answered from its file, as long as the requests are the same. */
export function recorded(model: Model, dir: string, scenario: string, now: string, resume = false): Model & { done(): void } {
  const path = recordingPath(dir, model.name, scenario);
  const partial = `${path}.partial`;
  const recording: Recording = { scenario, model: model.name, effort: model.effort, recorded_at: now, calls: [] };
  const paid = resume && existsSync(partial) ? (JSON.parse(readFileSync(partial, "utf8")) as Recording).calls : [];
  return {
    ...model,
    async call(params) {
      const request = fingerprint(params);
      const earlier = paid[recording.calls.length];
      if (earlier && earlier.request !== request) throw new RecordingError(`${partial} was recorded for other requests: record this survey again without --resume.`);
      const reply = earlier?.reply ?? (await model.call(params));
      recording.calls.push({ request, reply });
      if (earlier) return reply;
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(partial, `${JSON.stringify(recording, null, 1)}\n`);
      return reply;
    },
    done: () => renameSync(partial, path),
  };
}

export class RecordingError extends Error {
  override name = "RecordingError";
}

export function replayed(dir: string, name: string, scenario: string): Model & { done(): void } {
  const path = recordingPath(dir, name, scenario);
  if (!existsSync(path)) throw new RecordingError(`No recording at ${path}.`);
  const recording = JSON.parse(readFileSync(path, "utf8")) as Recording;
  let next = 0;
  return {
    name,
    effort: recording.effort,
    async call(params) {
      const call = recording.calls[next++];
      if (!call) throw new RecordingError(`${path} has only ${recording.calls.length} calls. The run no longer matches it: record it again.`);
      if (call.request !== fingerprint(params)) throw new RecordingError(`Call ${next} of ${path} was recorded for another request. The survey, the tools or the prompt changed: record it again.`);
      return call.reply;
    },
    done() {
      if (next !== recording.calls.length) throw new RecordingError(`The run used ${next} of the ${recording.calls.length} calls of ${path}. It no longer matches it: record it again.`);
    },
  };
}
