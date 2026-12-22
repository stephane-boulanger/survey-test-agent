// What a tester sees of a page: its texts and its controls, in reading order. No selector, id or address.

export type Role = "radio" | "checkbox" | "menu" | "field" | "button";

export interface TextLine {
  kind: "text";
  text: string;
}
export interface Control {
  kind: "control";
  role: Role;
  name: string;
  /** Radio buttons and checkboxes. */
  selected?: boolean;
  /** Text typed in a field, or the answer shown by a menu. */
  value?: string;
  /** The answers of a menu. */
  options?: string[];
}
export type Line = TextLine | Control;
export interface View {
  lines: Line[];
}

export type Step =
  | { do: "choose"; target: string }
  | { do: "write"; text: string }
  | { do: "press"; target: string };

/** The control a step used, with its name exactly as on the page. */
export interface Used {
  role: Role;
  name: string;
}

/** One survey open in a browser of its own. */
export interface Session {
  read(): Promise<View>;
  /** Performs one step; returns the control it used, or the reason when it cannot. */
  perform(step: Step): Promise<({ ok: true } & Used) | { ok: false; error: string }>;
  close(): Promise<void>;
}
/** Opens the survey from the start, with nothing kept from an earlier visit. */
export type OpenSurvey = (lang: "en" | "fr") => Promise<Session>;

/** Same text whatever the spaces and the style of the apostrophes and quotation marks. */
export const plain = (text: string) =>
  text
    .replace(/[\s\u00a0\u202f]+/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”«»]/g, '"')
    .trim()
    .toLowerCase();

/** A pattern for whole words: "0 = Not at all likely" is not found inside "10 = Not at all likely". */
export const wholeWords = (text: string) => `(?<![\\p{L}\\p{N}])${escaped(text)}(?![\\p{L}\\p{N}])`;
export const escaped = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

export const controls = (view: View) => view.lines.filter((l): l is Control => l.kind === "control");
export const texts = (view: View) => view.lines.filter((l): l is TextLine => l.kind === "text").map((l) => l.text);

/** The answers offered on the page, in order: radio buttons, checkboxes, or the lines of a menu. */
export const offered = (view: View): string[] => controls(view).flatMap((c) => (c.role === "menu" ? (c.options ?? []) : c.role === "radio" || c.role === "checkbox" ? [c.name] : []));

export const selected = (view: View): string[] => controls(view).flatMap((c) => (c.role === "menu" ? (c.value ? [c.value] : []) : c.selected ? [c.name] : []));

export const written = (view: View): string => controls(view).find((c) => c.role === "field")?.value ?? "";

export const progress = (view: View): number | null => {
  for (const text of texts(view)) {
    const percent = /(\d{1,3})\s*%/.exec(text);
    if (percent) return Number(percent[1]);
  }
  return null;
};

const describeLine = (line: Line): string => {
  if (line.kind === "text") return line.text;
  if (line.role === "radio") return `(${line.selected ? "x" : " "}) ${line.name}`;
  if (line.role === "checkbox") return `[${line.selected ? "x" : " "}] ${line.name}`;
  if (line.role === "menu") return `{menu, ${line.value ? `showing "${line.value}"` : "nothing chosen"}: ${(line.options ?? []).join(" | ")}}`;
  if (line.role === "field") return `{text field, ${line.value ? `${line.value.length} characters: "${line.value}"` : "empty"}}`;
  return `<${line.name}>`;
};

const isShortAnswer = (line: Line | undefined) => line?.kind === "control" && line.role === "radio" && line.name.length <= 2;

/** The page as the model reads it. The numbers of a scale share one line. */
export function describe(view: View): string {
  return view.lines.reduce((page, line, i) => page + (i === 0 ? "" : isShortAnswer(line) && isShortAnswer(view.lines[i - 1]) ? "  " : "\n") + describeLine(line), "");
}
