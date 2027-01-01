// The second fictional survey: Norvane Bank asks its customers how it is doing. The bank and every text are fictional.

import type { ChoiceQuestion, Option, Survey, Text } from "../src/survey/types.ts";

const t = (en: string, fr: string): Text => ({ en, fr });
const option = (id: string, en: string, fr: string, exclusive = false): Option => ({ id, label: t(en, fr), ...(exclusive ? { exclusive } : {}) });
const single = (id: string, text: Text, options: Option[], more: Partial<ChoiceQuestion> = {}): ChoiceQuestion => ({ id, kind: "single", control: "list", required: true, text, options, ...more });

const satisfaction = () => [
  option("1", "Very dissatisfied", "Très insatisfait"),
  option("2", "Dissatisfied", "Insatisfait"),
  option("3", "Neither satisfied nor dissatisfied", "Ni satisfait ni insatisfait"),
  option("4", "Satisfied", "Satisfait"),
  option("5", "Very satisfied", "Très satisfait"),
];
const contacted = { askIf: { question: "support", anyOf: ["yes"] } };

const questions: Survey["questions"] = [
  single(
    "recommend",
    t("How likely are you to recommend Norvane Bank to a friend or colleague?", "Quelle est la probabilité que vous recommandiez Norvane Bank à un ami ou un collègue ?"),
    Array.from({ length: 11 }, (_, n) => option(String(n), String(n), String(n))),
    { legend: [t("0 = Not at all likely", "0 = Pas du tout probable"), t("10 = Extremely likely", "10 = Extrêmement probable")] },
  ),
  {
    id: "improve",
    kind: "text",
    maxLength: 300,
    required: false,
    text: t("What should we improve first? (optional)", "Que devrions-nous améliorer en priorité ? (facultatif)"),
    askIf: { question: "recommend", anyOf: ["0", "1", "2", "3", "4", "5", "6"] },
  },
  {
    id: "liked",
    kind: "multi",
    control: "list",
    required: true,
    text: t("What do you like most about us? Select all that apply.", "Qu’appréciez-vous le plus chez nous ? Plusieurs réponses possibles."),
    options: [option("app", "The mobile app", "L’application mobile"), option("fees", "The fees", "Les frais"), option("service", "Customer service", "Le service client"), option("security", "Security", "La sécurité")],
    askIf: { question: "recommend", anyOf: ["9", "10"] },
  },
  single("app", t("How satisfied are you with the mobile app?", "Dans quelle mesure êtes-vous satisfait de l’application mobile ?"), satisfaction()),
  single("support", t("Did you contact customer service in the last 3 months?", "Avez-vous contacté le service client au cours des 3 derniers mois ?"), [option("yes", "Yes", "Oui"), option("no", "No", "Non")]),
  single("channel", t("How did you contact us?", "Comment nous avez-vous contactés ?"), [option("chat", "By chat", "Par chat"), option("phone", "By phone", "Par téléphone"), option("email", "By email", "Par e-mail")], contacted),
  single(
    "solved",
    t("Was your problem solved?", "Votre problème a-t-il été résolu ?"),
    [option("once", "Yes, the first time", "Oui, dès la première fois"), option("several", "Yes, after several contacts", "Oui, après plusieurs contacts"), option("no", "No, not yet", "Non, pas encore")],
    contacted,
  ),
  single("service", t("How satisfied are you with customer service?", "Dans quelle mesure êtes-vous satisfait du service client ?"), satisfaction(), contacted),
  {
    id: "products",
    kind: "multi",
    control: "list",
    required: true,
    text: t("Which of these do you have with us? Select all that apply.", "Lesquels de ces produits avez-vous chez nous ? Plusieurs réponses possibles."),
    options: [
      option("savings", "Savings account", "Compte d’épargne"),
      option("card", "Credit card", "Carte de crédit"),
      option("loan", "Home loan", "Prêt immobilier"),
      option("none", "None of these", "Aucun de ces produits", true),
    ],
  },
  single("fees", t("Are the fees on your credit card clear?", "Les frais de votre carte de crédit sont-ils clairs ?"), [option("yes", "Yes, all of them", "Oui, tous"), option("some", "Only some of them", "Seulement certains"), option("no", "No", "Non")], {
    askIf: { question: "products", anyOf: ["card"] },
  }),
  single("contact", t("May we contact you about your answers?", "Pouvons-nous vous contacter au sujet de vos réponses ?"), [option("yes", "Yes", "Oui"), option("no", "No", "Non")]),
  { id: "email", kind: "email", maxLength: 120, required: true, text: t("What is your email address?", "Quelle est votre adresse e-mail ?"), askIf: { question: "contact", anyOf: ["yes"] } },
];

export const BANK_SURVEY: Survey = {
  brand: "Norvane Bank",
  questions,
  thanks: t("Thank you for helping Norvane Bank do better.", "Merci d’aider Norvane Bank à progresser."),
  // What LimeSurvey does by itself. The engine needs it to say where each answer leads.
  behaviour: { clearsExclusive: true, keepsAnswersOnBack: true, backSkipsConditional: false, checksEmail: true, progress: {}, pipesRoute: "never" },
  look: "plain",
  missingAnswer: t("", ""),
  invalidEmail: t("Please enter a valid email address.", "Merci de saisir une adresse e-mail valide."),
};
