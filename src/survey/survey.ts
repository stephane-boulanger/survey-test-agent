// The invented survey, as it should be: Velane Night Trains asks its passengers about their night.
// The company, the routes and every text were made up for this project.

import type { ChoiceQuestion, Option, Survey, Text } from "./types.ts";

const t = (en: string, fr: string): Text => ({ en, fr });
const option = (id: string, en: string, fr: string, exclusive = false): Option => ({ id, label: t(en, fr), ...(exclusive ? { exclusive } : {}) });

export const ROUTES = [
  option("vienna", "Paris to Vienna", "Paris – Vienne"),
  option("milan", "Brussels to Milan", "Bruxelles – Milan"),
  option("barcelona", "Lyon to Barcelona", "Lyon – Barcelone"),
];

export const SERVICES = [
  option("restaurant", "Restaurant car", "Voiture-restaurant"),
  option("shower", "Shower", "Douche"),
  option("bike", "Bike space", "Emplacement vélo"),
  option("luggage", "Luggage service", "Service bagages"),
  option("none", "None of these", "Aucun de ces services", true),
];

export const SATISFACTION = [
  option("1", "Very dissatisfied", "Très insatisfait"),
  option("2", "Dissatisfied", "Insatisfait"),
  option("3", "Neither satisfied nor dissatisfied", "Ni satisfait ni insatisfait"),
  option("4", "Satisfied", "Satisfait"),
  option("5", "Very satisfied", "Très satisfait"),
];

const satisfactionWith = (service: Option): ChoiceQuestion => ({
  id: `satisfaction_${service.id}`,
  kind: "single",
  control: "list",
  required: true,
  text: t(`How satisfied were you with this service: ${service.label.en}?`, `Dans quelle mesure avez-vous été satisfait de ce service : ${service.label.fr} ?`),
  options: SATISFACTION,
  askIf: { question: "services", anyOf: [service.id] },
});

const questions: Survey["questions"] = [
  { id: "route", kind: "single", control: "list", required: true, text: t("Which night train did you take?", "Quel train de nuit avez-vous pris ?"), options: ROUTES },
  {
    id: "recommend",
    kind: "single",
    control: "list",
    required: true,
    text: t(
      "How likely are you to recommend the [route] night train to a friend?",
      "Quelle est la probabilité que vous recommandiez le train de nuit [route] à un ami ?",
    ),
    options: Array.from({ length: 11 }, (_, n) => option(String(n), String(n), String(n))),
    legend: [t("0 = Not at all likely", "0 = Pas du tout probable"), t("10 = Extremely likely", "10 = Extrêmement probable")],
  },
  {
    id: "fix_first",
    kind: "text",
    maxLength: 200,
    required: false,
    text: t("What should we fix first? (optional)", "Que devrions-nous améliorer en priorité ? (facultatif)"),
    askIf: { question: "recommend", anyOf: ["0", "1", "2", "3", "4", "5", "6"] },
  },
  {
    id: "enjoyed",
    kind: "multi",
    control: "list",
    required: true,
    text: t("What did you enjoy most? Select all that apply.", "Qu’avez-vous le plus apprécié ? Plusieurs réponses possibles."),
    options: [
      option("bed", "The bed", "Le lit"),
      option("quiet", "The quiet", "Le calme"),
      option("crew", "The crew", "L’équipage"),
      option("breakfast", "Breakfast", "Le petit-déjeuner"),
    ],
    askIf: { question: "recommend", anyOf: ["9", "10"] },
  },
  {
    id: "arrival",
    kind: "single",
    control: "list",
    required: true,
    text: t("Did your train arrive on time?", "Votre train est-il arrivé à l’heure ?"),
    options: [
      option("on_time", "On time", "À l’heure"),
      option("under_1h", "Less than 1 hour late", "Moins d’une heure de retard"),
      option("over_1h", "1 hour late or more", "Une heure de retard ou plus"),
    ],
  },
  {
    id: "informed",
    kind: "single",
    control: "list",
    required: true,
    text: t("Did we keep you informed about the delay?", "Vous avons-nous tenu informé du retard ?"),
    options: [option("yes", "Yes", "Oui"), option("no", "No", "Non"), option("unsure", "I do not remember", "Je ne me souviens pas")],
    askIf: { question: "arrival", anyOf: ["over_1h"] },
  },
  {
    id: "services",
    kind: "multi",
    control: "list",
    required: true,
    text: t("Which services did you use on board? Select all that apply.", "Quels services avez-vous utilisés à bord ? Plusieurs réponses possibles."),
    options: SERVICES,
  },
  ...SERVICES.filter((s) => !s.exclusive).map(satisfactionWith),
  {
    id: "contact",
    kind: "single",
    control: "list",
    required: true,
    text: t("May we contact you about your answers?", "Pouvons-nous vous contacter au sujet de vos réponses ?"),
    options: [option("yes", "Yes", "Oui"), option("no", "No", "Non")],
  },
  {
    id: "email",
    kind: "email",
    maxLength: 120,
    required: true,
    text: t("What is your email address?", "Quelle est votre adresse e-mail ?"),
    askIf: { question: "contact", anyOf: ["yes"] },
  },
];

export const CLEAN_SURVEY: Survey = {
  brand: "Velane Night Trains",
  questions,
  thanks: t("Thank you for telling us about your night on the [route] train.", "Merci de nous avoir parlé de votre nuit à bord du train [route]."),
  behaviour: {
    clearsExclusive: true,
    keepsAnswersOnBack: true,
    backSkipsConditional: false,
    checksEmail: true,
    progress: Object.fromEntries(questions.map((q, i) => [q.id, Math.round((i / questions.length) * 100)])),
    pipesRoute: "chosen",
  },
  look: "plain",
  missingAnswer: t("Please answer this question to continue.", "Merci de répondre à cette question pour continuer."),
  invalidEmail: t("Please enter a valid email address.", "Merci de saisir une adresse e-mail valide."),
};
