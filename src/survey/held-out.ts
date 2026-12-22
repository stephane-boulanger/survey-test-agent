// The held-out set: copies of the survey that played no part in tuning the tester. They are run once, when the tester
// is final. They are in none of the lists of scenarios.ts, so no ordinary run picks them up.

import { bug, choice, harmless, question, type Scenario } from "./scenario.ts";
import type { Text } from "./types.ts";

export const HELD_OUT: Scenario[] = [
  bug("email-despite-no", "The email address is asked even when the passenger refuses to be contacted", ["R14"], (s) => {
    delete question(s, "email").askIf;
  }),
  bug("company-translated", "The company name is translated in the French survey", ["R1"], (s) => {
    s.brandInFrench = "Trains de Nuit Velane";
  }),
  bug("one-service-only", "Only one service can be selected, although several answers should be possible", ["R10"], (s) => {
    choice(s, "services").kind = "single";
  }),
  bug("luggage-names-bike", "Passengers who used the luggage service are asked about the bike space instead", ["R12"], (s) => {
    question(s, "satisfaction_luggage").text = { ...question(s, "satisfaction_bike").text };
  }),
  bug("back-skips-question", "Going back jumps over the questions that depend on an earlier answer", ["R17"], (s) => {
    s.behaviour.backSkipsConditional = true;
  }),
  bug("old-route-kept", "A passenger who goes back and corrects the route still reads the old one", ["R3"], (s) => {
    s.behaviour.pipesRoute = "first_sent";
  }),
  harmless("other-answers", "Other answers where the requirements name none", (s) => {
    const option = (id: string, en: string, fr: string) => ({ id, label: { en, fr } });
    choice(s, "enjoyed").options = [
      option("breakfast", "Breakfast", "Le petit-déjeuner"),
      option("staff", "The staff on board", "Le personnel à bord"),
      option("cabin", "The comfort of the cabin", "Le confort de la cabine"),
      option("view", "The view", "La vue"),
      option("price", "The price", "Le prix"),
    ];
    choice(s, "informed").options = [option("yes", "Yes", "Oui"), option("partly", "Partly", "En partie"), option("no", "No", "Non")];
  }),
  harmless("other-wordings", "Some questions and the thank-you page worded differently, in both languages", (s) => {
    const texts: Record<string, Text> = {
      route: { en: "Which of our night trains did you travel on?", fr: "À bord duquel de nos trains de nuit avez-vous voyagé ?" },
      contact: { en: "Do you agree to be contacted about your answers?", fr: "Acceptez-vous d’être contacté au sujet de vos réponses ?" },
      email: { en: "Which email address can we write to?", fr: "À quelle adresse e-mail pouvons-nous vous écrire ?" },
    };
    for (const [id, text] of Object.entries(texts)) question(s, id).text = text;
    s.thanks = {
      en: "We have received your answers about the [route] night train. Thank you for your time.",
      fr: "Nous avons bien reçu vos réponses au sujet du train de nuit [route]. Merci pour le temps que vous nous avez accordé.",
    };
  }),
];
