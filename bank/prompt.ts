// The agent's own instructions, with the three phrases that spoke of trains changed for a bank.

import { SYSTEM_PROMPT as PUBLISHED } from "../src/tester/prompt.ts?published";
import { specText } from "./spec.ts";

const CHANGES = [
  ["as a passenger would", "as a customer would"],
  ["a route other than the first one, several services in the same visit", "a product other than the first one, several products in the same visit"],
  ["a passenger who reads the French", "a customer who reads the French"],
] as const;

export const SYSTEM_PROMPT = CHANGES.reduce((prompt, [from, to]) => {
  if (prompt.split(from).length !== 2) throw new Error(`The published instructions no longer say "${from}" once.`);
  return prompt.replace(from, to);
}, PUBLISHED);
export const firstMessage = () => `Specification of the Norvane Bank survey\n\n${specText()}\n\nTest the survey against it.`;
