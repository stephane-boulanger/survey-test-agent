import { mountSurvey } from "./page.ts";
import { scenarioById } from "./scenarios.ts";

const params = new URLSearchParams(location.search);
const scenario = scenarioById(params.get("s") ?? "clean");
mountSurvey(document.querySelector("#survey")!, params.has("repaired") ? scenario.repaired : scenario.survey, params.get("lang") === "fr" ? "fr" : "en");
