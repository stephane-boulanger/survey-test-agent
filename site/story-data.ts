// What the bank story is played from. Written by bank/story.ts.

import type { Step } from "../src/browser/view.ts";

/** One page, and the place on it that matters: left, top, width and height, as parts of the picture. */
export interface Shot {
  file: string;
  box: [number, number, number, number];
}
/** The same pages on a computer and on a phone. */
export type Shots = Record<"wide" | "phone", Shot[]>;
/** One change made to the survey file. */
export interface Diff {
  where: string;
  what: string;
  before: string;
  after: string;
}
export interface StoryBug {
  requirement: string;
  rule: string;
  title: string;
  lang: "en" | "fr";
  steps: Step[];
  expects: string;
  found: string;
  /** The text that should be on the last page and is not. */
  missing: string | null;
  /** One picture before each step, and one of the last page. */
  before: Shots;
  after: Shots;
  fixed: boolean;
  explanation: string;
  diffs: Diff[];
  /** Why each earlier proposal was sent back. */
  rejected: string[];
  /** The whole series of tests, before and after this correction. */
  passing: { before: number; after: number; of: number };
}
export interface Story {
  model: string;
  rules: number;
  planted: number;
  found: number;
  falseAlarms: number;
  pages: number;
  tried: number;
  toTry: number;
  usd: number;
  seconds: number;
  bugs: StoryBug[];
}
