import type { Model, Params, Reply } from "../src/tester/model.ts";

export interface Call {
  name: string;
  input: unknown;
}
const USAGE = { input: 100, output: 10, cache_read: 0, cache_write: 0 };

/** A model that follows a script: each turn is a list of tool calls, a text, or a function of the last request. */
export function scripted(turns: (Call[] | string | ((params: Params) => Call[]))[], stop?: string | ((turn: number) => string | undefined)): Model & { seen: Params[] } {
  const seen: Params[] = [];
  return {
    name: "claude-haiku-5-5",
    effort: "low",
    seen,
    call(params): Promise<Reply> {
      const turn = turns[seen.length] ?? [{ name: "finish", input: { summary: "Done." } }];
      seen.push(params);
      const calls = typeof turn === "function" ? turn(params) : turn;
      const content = typeof calls === "string" ? [{ type: "text", text: calls, citations: null }] : calls.map((c, i) => ({ type: "tool_use", id: `call_${seen.length}_${i}`, name: c.name, input: c.input }));
      return Promise.resolve({ stop_reason: (typeof stop === "function" ? stop(seen.length) : stop) ?? (typeof calls === "string" ? "end_turn" : "tool_use"), content: content as Reply["content"], usage: USAGE, usd: 0.001, served_by: "claude-haiku-5-5", latency_ms: 5 });
    },
  };
}

/** The text of the tool results sent back in a request. */
export const lastResults = (params: Params) => {
  const content = params.messages.at(-1)!.content;
  if (!content) return "";
  return typeof content === "string" ? content : content.map((b) => (b.type === "tool_result" ? `${b.is_error ? "ERROR " : ""}${String(b.content)}` : "")).join("\n");
};
