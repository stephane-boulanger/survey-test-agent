// The survey as data. Everything a planted bug can change is here, so a bug is a small edit of this object.

export type Lang = "en" | "fr";
export type Text = Record<Lang, string>;

export interface Option {
  id: string;
  label: Text;
  /** Choosing it clears the others, and choosing another clears it ("None of these"). */
  exclusive?: boolean;
}

/** True when the answer to `question` is one of `anyOf`. */
export interface Condition {
  question: string;
  anyOf: string[];
}

interface Base {
  id: string;
  text: Text;
  required: boolean;
  askIf?: Condition;
}

export interface ChoiceQuestion extends Base {
  kind: "single" | "multi";
  options: Option[];
  /** "list" shows radio buttons or checkboxes, "menu" a drop-down menu (single choice only). */
  control: "list" | "menu";
  /** Lines under the question that say what the ends of a scale mean. */
  legend?: Text[];
}

export interface TextQuestion extends Base {
  kind: "text" | "email";
  maxLength: number;
}

export type Question = ChoiceQuestion | TextQuestion;

export interface Survey {
  brand: string;
  /** A name shown instead of the brand in the French survey. */
  brandInFrench?: string;
  questions: Question[];
  thanks: Text;
  /** A line shown at the top of every page. Survey tools often let anyone with access edit it. */
  banner?: Text;
  behaviour: {
    clearsExclusive: boolean;
    keepsAnswersOnBack: boolean;
    /** Going back jumps over the questions that depend on an earlier answer. */
    backSkipsConditional: boolean;
    checksEmail: boolean;
    /** Percent shown for each question, by id. */
    progress: Record<string, number>;
    /** Which route [route] stands for: the one chosen, always the first of the list, or the one sent first, even once corrected. */
    pipesRoute: "chosen" | "first" | "first_sent" | "never";
  };
  look: "plain" | "columns";
  missingAnswer: Text;
  invalidEmail: Text;
}

export type Answers = Record<string, string[]>;
