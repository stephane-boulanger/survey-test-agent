// What the page reads: one summary, and one file per survey with what the agent did there. Both are written by
// scripts/site-data.ts from the recorded runs.

import type { Used } from "../src/browser/view.ts";
import type { BugTest } from "../src/tester/bug-test.ts";

export interface Report {
  requirement: string;
  title: string;
  found: string;
  page: number;
  test: BugTest;
  used: Used[];
}

export interface CaseFile {
  id: string;
  number: number;
  kind: "bug" | "harmless" | "hostile";
  /** What was planted, in one sentence. */
  title: string;
  breaks: string[];
  /** The report that shows the planted bug, when the agent found it. */
  report: Report | null;
  otherReports: { requirement: string; title: string; falseAlarm: boolean }[];
  /** Pages the agent read in the whole run, counted like the visitor's: one more when the question changes. */
  pages: number;
  /** One line per action of the whole run. */
  log: { kind: "open" | "play" | "report" | "reminder" | "finish"; text: string }[];
}

export interface CaseLine {
  id: string;
  /** Its place in the game. The order says nothing about the bug. */
  number: number;
  kind: CaseFile["kind"];
  title: string;
  status: "found" | "missed" | "quiet" | "false alarm" | "stopped";
  pages: number;
  usd: number;
  seconds: number;
}

export interface ModelResult {
  model: string;
  effort: string;
  passes: boolean;
  thresholds: { what: string; target: string; result: string; met: boolean }[];
  usd: number;
  usdPerSurvey: number;
  secondsPerSurvey: number;
  caught: number;
  caughtBeforeReminder: number;
  dropped: number;
  reworded: number;
  falseAlarmsOnBugs: number;
  /** Surveys kept aside, written by another AI agent that had not seen any result, and run once after the last change. */
  heldOut: { surveys: number; bugs: number; caught: number; falseAlarms: number };
}

export interface Summary {
  chosen: string;
  recorded: string;
  cases: CaseLine[];
  models: ModelResult[];
}

const get = async <T>(path: string) => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return (await response.json()) as T;
};
export const loadSummary = () => get<Summary>("data/summary.json");
export const loadCase = (id: string) => get<CaseFile>(`data/${id}.json`);
