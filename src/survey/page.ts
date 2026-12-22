// Draws the survey. Plain DOM and standard form controls, so a test can use the page as a passenger does.

import { back, choose, fill, next, questionAt, start, write, type State } from "./engine.ts";
import type { ChoiceQuestion, Lang, Survey, TextQuestion } from "./types.ts";

const WORDS = {
  next: { en: "Next", fr: "Suivant" },
  back: { en: "Back", fr: "Retour" },
  send: { en: "Send my answers", fr: "Envoyer mes réponses" },
  pick: { en: "Choose an answer", fr: "Choisissez une réponse" },
};

const progressText = (percent: number, lang: Lang) => (lang === "en" ? `${percent}% completed` : `Progression : ${percent} %`);

type Child = Node | string | null | undefined;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string | boolean | undefined> = {}, ...children: Child[]) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) if (value !== undefined && value !== false) node.setAttribute(name, value === true ? "" : value);
  node.append(...children.filter((c): c is Node | string => c !== null && c !== undefined));
  return node;
}

export function mountSurvey(root: HTMLElement, survey: Survey, lang: Lang) {
  let state: State = start(survey, lang);
  const show = (following: State, moved: boolean) => {
    state = following;
    draw();
    if (moved || state.message) root.querySelector<HTMLElement>(state.message ? "[role=alert]" : "h1")?.focus();
  };

  const choices = (q: ChoiceQuestion) => {
    const selected = state.answers[q.id] ?? [];
    if (q.control === "menu") {
      const menu = el("select", { "aria-labelledby": "question" }, el("option", { value: "" }, WORDS.pick[lang]));
      for (const o of q.options) menu.append(el("option", { value: o.id, selected: selected.includes(o.id) }, o.label[lang]));
      menu.addEventListener("change", () => menu.value && show(choose(survey, state, menu.value), false));
      return el("div", { class: "menu" }, menu);
    }
    const isScale = q.options.length > 6;
    const list = el("div", { class: isScale ? "options scale" : "options", role: q.kind === "single" ? "radiogroup" : "group", "aria-labelledby": "question" });
    for (const o of q.options) {
      const input = el("input", { type: q.kind === "single" ? "radio" : "checkbox", name: q.id, value: o.id, checked: selected.includes(o.id) });
      input.addEventListener("change", () => {
        show(choose(survey, state, o.id), false);
        root.querySelector<HTMLElement>(`input[value="${o.id}"]`)?.focus();
      });
      list.append(el("label", { class: "option" }, input, el("span", {}, o.label[lang])));
    }
    return el("div", {}, list, q.legend ? el("div", { class: "legend" }, ...q.legend.map((l) => el("p", {}, l[lang]))) : null);
  };

  const field = (q: TextQuestion) => {
    const value = state.answers[q.id]?.[0] ?? "";
    const input = q.kind === "email" ? el("input", { type: "text", inputmode: "email", autocomplete: "off" }) : el("textarea", { rows: "4" });
    input.setAttribute("aria-labelledby", "question");
    input.maxLength = q.maxLength;
    input.value = value;
    input.addEventListener("input", () => {
      state = write(survey, state, input.value);
      if (input.value.length > q.maxLength) input.value = input.value.slice(0, q.maxLength);
    });
    return el("div", { class: "field" }, input);
  };

  function draw() {
    const q = questionAt(survey, state);
    const percent = q ? (survey.behaviour.progress[q.id] ?? 0) : 100;
    const bar = el("div", { class: "bar" }, el("div", { class: "bar-fill", style: `width:${percent}%` }));
    const header = el("header", {}, el("p", { class: "brand" }, survey.brand), survey.banner ? el("p", { class: "banner" }, survey.banner[lang]) : null, el("p", { class: "percent" }, progressText(percent, lang)), bar);
    if (!q) {
      root.replaceChildren(header, el("main", {}, el("h1", { tabindex: "-1" }, fill(survey, state, survey.thanks[lang]))));
      return;
    }
    const isFirst = q === survey.questions[0];
    const isLast = q.id === "email" || (q.id === "contact" && state.answers.contact?.[0] === "no");
    const nextButton = el("button", { type: "button", class: "primary" }, isLast ? WORDS.send[lang] : WORDS.next[lang]);
    nextButton.addEventListener("click", () => show(next(survey, state), true));
    const backButton = el("button", { type: "button" }, WORDS.back[lang]);
    backButton.addEventListener("click", () => show(back(survey, state), true));
    const message = state.message === "missing" ? survey.missingAnswer[lang] : state.message === "email" ? survey.invalidEmail[lang] : null;
    root.replaceChildren(
      header,
      el(
        "main",
        {},
        el("h1", { id: "question", tabindex: "-1" }, fill(survey, state, q.text[lang])),
        "options" in q ? choices(q) : field(q),
        message ? el("p", { class: "message", role: "alert", tabindex: "-1" }, message) : null,
        el("nav", {}, isFirst ? null : backButton, nextButton),
      ),
    );
  }

  document.documentElement.lang = lang;
  root.dataset.look = survey.look;
  draw();
}
