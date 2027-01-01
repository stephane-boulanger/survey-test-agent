// node bank/check.ts [bugs]   the whole series, on the clean survey or on the one with the planted bugs. No model is called.

import { CHECKS } from "./checks.ts";
import { launch } from "./limesurvey/browser.ts";
import { publish } from "./limesurvey/server.ts";
import { rowsOf } from "./limesurvey/survey-file.ts";
import { runAll } from "./run-checks.ts";
import { BANK_SURVEY } from "./survey.ts";

const withBugs = process.argv.includes("bugs");
const survey = withBugs ? (await import("./bugs.ts")).SURVEY_WITH_BUGS : BANK_SURVEY;
const sid = withBugs ? 300901 : 300900;
await publish(sid, rowsOf(survey));
const browser = await launch();
const results = await runAll(browser, sid, CHECKS.map((c) => c.test)).finally(() => browser.close());
for (const [i, r] of results.entries()) if (r.outcome !== "passes") console.log(`${CHECKS[i]!.requirement} ${CHECKS[i]!.title}: ${r.outcome}. ${r.outcome === "cannot_run" ? r.error : r.found}`);
console.log(`${results.filter((r) => r.outcome === "passes").length} of ${results.length} pass`);
