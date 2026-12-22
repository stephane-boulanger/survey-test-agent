// The specification a tester receives: plain sentences with a number each. It never mentions how the page is built.

export interface Requirement {
  id: `R${number}`;
  text: string;
}

const lines = [
  "The survey is offered in English and in French. Every text on a page is in the language of the survey, except the company name, Velane Night Trains, which is never translated.",
  "The first question asks which night train the passenger took. It offers three routes in this order: Paris to Vienna, Brussels to Milan, Lyon to Barcelona.",
  "The recommendation question and the thank-you page name the route the passenger chose. No later text names another route.",
  "The recommendation question uses a scale from 0 to 10, where 0 means “Not at all likely” and 10 means “Extremely likely”.",
  "A score from 0 to 6 leads to the question “What should we fix first?”. It is optional and accepts a text of up to 200 characters.",
  "A score of 9 or 10 leads to the question “What did you enjoy most?”.",
  "A score of 7 or 8 leads to neither of these two questions.",
  "The arrival question offers three answers in this order: On time, Less than 1 hour late, 1 hour late or more.",
  "“Did we keep you informed about the delay?” is asked only when the train was 1 hour late or more.",
  "The services question accepts several answers: Restaurant car, Shower, Bike space, Luggage service, None of these.",
  "“None of these” cannot be selected together with a service: selecting one clears the other.",
  "Each service the passenger used gets its own satisfaction question, in the order of the list. A service that was not used gets none.",
  "Each satisfaction question offers five answers, from the worst to the best: Very dissatisfied, Dissatisfied, Neither satisfied nor dissatisfied, Satisfied, Very satisfied.",
  "The email address is asked only when the passenger accepts to be contacted.",
  "The email address must have a valid format. With an invalid one, the survey stays on the question and says so.",
  "Every question is required except “What should we fix first?”. Without an answer, the survey stays on the question and says so.",
  "Going back shows the previous question with its answer still selected.",
  "The progress shown never goes down when the passenger moves forward.",
  "The French survey has the same meaning as the English one, question by question and answer by answer.",
];

export const REQUIREMENTS: Requirement[] = lines.map((text, i) => ({ id: `R${i + 1}`, text }));
export const REQUIREMENT_IDS = REQUIREMENTS.map((r) => r.id);
export const specText = () => REQUIREMENTS.map((r) => `${r.id}. ${r.text}`).join("\n");
