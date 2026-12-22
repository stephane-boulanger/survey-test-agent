// The agent's four tools. It cannot type an address, open another site or run code: it can only use the survey.

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { REQUIREMENT_IDS } from "../survey/spec.ts";
import { ReportedExpectation } from "./expectation.ts";

export const MAX_STEPS_PER_CALL = 40;

const Step = z.union([
  z.strictObject({ do: z.literal("choose"), target: z.string().describe("The answer, written as on the page. Choosing a selected checkbox clears it.") }),
  z.strictObject({ do: z.literal("write"), text: z.string().describe("The text to put in the page's text field. It replaces what is there.") }),
  z.strictObject({ do: z.literal("press"), target: z.string().describe("The button, written as on the page, without the < > signs.") }),
]);

export const INPUTS = {
  open_survey: z.strictObject({ language: z.enum(["en", "fr"]) }),
  play: z.strictObject({ steps: z.array(Step) }),
  report_bug: z.strictObject({
    page: z.number().int().describe("The number of the page where the test ends: the one that shows the fault. When the survey wrongly accepts, refuses, clears or cuts something, that is the page after the action, not the page before it."),
    requirement: z.enum(REQUIREMENT_IDS as [string, ...string[]]),
    title: z.string().describe("The bug in one short sentence, for the person who will fix it."),
    expectation: ReportedExpectation,
    replaces: z.number().int().nullable().describe("The number of a recorded bug that this report corrects, or null for a new bug."),
  }),
  finish: z.strictObject({ summary: z.string().describe("Two or three sentences: what you tested and what you found.") }),
};
export type ToolName = keyof typeof INPUTS;

const DESCRIPTIONS: Record<ToolName, string> = {
  open_survey: "Opens the survey from its first page in a new browser, in English (en) or in French (fr). Answers from earlier visits are gone. Returns the first page.",
  play: `Does the steps in order, at most ${MAX_STEPS_PER_CALL}, and returns the page after each button press and after the last step, each with its number. Between two presses, only the answers held when the button was pressed are shown. It stops at the first step the page does not allow and says why.`,
  report_bug: "Reports a bug seen on a page. The steps that led to that page are replayed in a fresh browser and the expectation is checked there. The bug is recorded only if the expectation is not met. The answer says where the test ended: if the fault does not show there, report it again on the right page and give the number of the bug it replaces.",
  finish: "Ends the test. If parts of the specification have not been tried, returns the list instead.",
};

/** JSON Schema as strict tools accept it: without the number limits Zod adds for integers. */
function jsonSchema(schema: z.ZodType): Anthropic.Tool.InputSchema {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (node === null || typeof node !== "object") return node;
    return Object.fromEntries(Object.entries(node).filter(([key]) => !["$schema", "minimum", "maximum"].includes(key)).map(([key, value]) => [key, strip(value)]));
  };
  return strip(z.toJSONSchema(schema)) as Anthropic.Tool.InputSchema;
}

export const TOOLS = (Object.keys(INPUTS) as ToolName[]).map((name) => ({ name, description: DESCRIPTIONS[name], strict: true, input_schema: jsonSchema(INPUTS[name]) }));
