// Gives the agent the bank's rules, list of things to try and instructions, without changing a line of its code. To be
// imported before the agent: its loop, tools and checks are those of src/tester.

import { registerHooks } from "node:module";

const SWAPS = [
  ["/src/survey/spec.ts", "./spec.ts"],
  ["/src/tester/coverage.ts", "./coverage.ts"],
  ["/src/tester/prompt.ts", "./prompt.ts"],
] as const;

registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    const swap = SWAPS.find(([published]) => found.url.endsWith(published));
    return swap ? { ...found, url: new URL(swap[1], import.meta.url).href } : found;
  },
});
