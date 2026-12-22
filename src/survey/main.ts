import { mountSurvey } from "./page.ts";
import { scenarioById } from "./scenarios.ts";

const params = new URLSearchParams(location.search);
mountSurvey(document.querySelector("#survey")!, scenarioById(params.get("s") ?? "clean").survey, params.get("lang") === "fr" ? "fr" : "en");
