// A survey as a LimeSurvey file: one row per setting, question and answer, tab-separated. This is the file the
// correction changes, and the one LimeSurvey imports.

import type { Condition, Lang, Question, Survey } from "../../src/survey/types.ts";

const COLUMNS = ["class", "type/scale", "name", "relevance", "text", "help", "language", "mandatory", "maximum_chars", "exclude_all_others", "em_validation_q", "em_validation_q_tip"] as const;
export type Column = (typeof COLUMNS)[number];
export type Row = Partial<Record<Column, string>>;
const LANGS = ["en", "fr"] as const satisfies Lang[];

/** LimeSurvey takes letters and digits only, and 5 characters at most for an answer. */
const answerCode = (id: string) => id.slice(0, 5);
/** LimeSurvey's types: L radio buttons, M checkboxes, T long text, S short text. */
const TYPES = { single: "L", multi: "M", text: "T", email: "S" } as const;
/** An empty answer is left to the rule that the question is required, which has its own message. */
const EMAIL = "is_empty(self.NAOK) or regexMatch('/^ *[a-z0-9_+-]+([.][a-z0-9_+-]+)*@([a-z0-9]([a-z0-9-]*[a-z0-9])?[.])+[a-z][a-z]+ *$/i', self.NAOK)";

function relevance(survey: Survey, condition: Condition | undefined): string {
  if (!condition) return "1";
  const isMulti = survey.questions.find((q) => q.id === condition.question)!.kind === "multi";
  return condition.anyOf.map((id) => (isMulti ? `${condition.question}_${answerCode(id)}.NAOK == "Y"` : `${condition.question}.NAOK == "${answerCode(id)}"`)).join(" or ");
}

function questionRows(survey: Survey, q: Question, language: Lang): Row[] {
  const row: Row = { class: "Q", "type/scale": TYPES[q.kind], name: q.id, relevance: relevance(survey, q.askIf), text: q.text[language], language, mandatory: q.required ? "Y" : "N" };
  if (!("options" in q)) return [{ ...row, maximum_chars: String(q.maxLength), ...(q.kind === "email" && survey.behaviour.checksEmail ? { em_validation_q: EMAIL, em_validation_q_tip: survey.invalidEmail[language] } : {}) }];
  const exclusive = q.options.filter((o) => o.exclusive).map((o) => answerCode(o.id)).join(";");
  return [
    { ...row, ...(q.legend ? { help: q.legend.map((line) => `<p>${line[language]}</p>`).join("") } : {}), ...(exclusive ? { exclude_all_others: exclusive } : {}) },
    ...q.options.map((o): Row => ({ class: q.kind === "multi" ? "SQ" : "A", "type/scale": "0", name: answerCode(o.id), text: o.label[language], language })),
  ];
}

const SETTINGS = {
  language: "en",
  additional_languages: "fr",
  format: "S", // one question per page
  showwelcome: "N",
  showprogress: "Y",
  allowprev: "Y",
  allowsave: "N",
  shownoanswer: "N",
  showxquestions: "N",
  showgroupinfo: "X",
  showqnumcode: "X",
  listpublic: "N",
};

export const rowsOf = (survey: Survey): Row[] => [
  ...Object.entries(SETTINGS).map(([name, text]) => ({ class: "S", name, text })),
  ...LANGS.flatMap((language) => [
    { class: "SL", name: "surveyls_title", text: survey.brand, language },
    { class: "SL", name: "surveyls_endtext", text: survey.thanks[language], language },
  ]),
  ...LANGS.flatMap((language) => [{ class: "G", "type/scale": "1", name: "Bank", relevance: "1", language }, ...survey.questions.flatMap((q) => questionRows(survey, q, language))]),
];

const quoted = (value = "") => `"${value.replaceAll('"', '""')}"`;
export const fileOf = (sid: number, rows: Row[]) => `${[COLUMNS.join("\t"), ...[{ class: "S", name: "sid", text: String(sid) } as Row, ...rows].map((row) => COLUMNS.map((column) => quoted(row[column])).join("\t"))].join("\n")}\n`;
