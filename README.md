# Survey Test Agent

**An AI agent tests a survey in a real browser and writes a failing test for each bug it finds. Code runs every test again before anyone reads the report.**

[Play the demo](https://stephane-boulanger.github.io/survey-test-agent/): find the bug before the agent does.

<!-- demo -->

## Why

Before a survey goes out, someone has to click through every path, in every language, and compare it with the specification. It is slow, and the usual misses are small: a question shown to the wrong people, a scale in reverse order, one answer left in English.

A language model can do the clicking and the reading. The hard part is trusting what it reports. So here, **a bug report is a test**: a language, the steps from the first page, and what the page should show. If a fresh browser does not see the same fault, the report is dropped.

## Results

<!-- results -->

The thresholds were written before the first recorded run. A report counts only if its test fails on the survey with the bug **and** passes once that bug is repaired, so no model grades another model.

## How it works

| Step | Done by |
| --- | --- |
| Choose the answers, read the pages, compare them with the 19 rules | Model |
| Write the test for a bug | Model |
| Refuse a report that expects words found neither in the rules nor on a page | Code |
| Run the test in a fresh browser, keep the bug or drop it | Code |
| Track every branch and limit of the survey, and list what was not tried | Code |
| Stop at the limits: turns, steps, reports, dollars | Code |

The agent has four tools: `open_survey`, `play`, `report_bug` and `finish`. The loop is written directly on the Claude API, about 200 lines in [`src/tester/agent.ts`](src/tester/agent.ts). Every kept report can be exported as a Playwright test.

## Run it

Node 24 is needed.

```bash
npm ci
npx playwright install chromium
npm run eval     # replays the recorded model on a real browser: no key, no cost
npm test
npm run dev      # the demo page
```

To record new runs with the real model, the limit in dollars is required:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm run eval -- --record --max-usd 2
```

## Limits

- One invented survey, in two languages. A real one can be longer, with less clear rules.
- The bugs were planted by the author of the agent. They are common faults, not a sample of real ones.
- One run per survey and per model: a new recording can give a different result.
- The coverage list is written for this survey. Another survey needs its own.

The survey, the company and its routes are invented. The code is under the [MIT license](LICENSE). It was written with AI agents; the scope, the rules, the thresholds and the budget were set by a person.
