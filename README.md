# Survey Test Agent

[![CI](https://github.com/stephane-boulanger/survey-test-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/stephane-boulanger/survey-test-agent/actions/workflows/ci.yml)

**One answer left in English. A scale upside down. A question shown to the wrong people. This AI agent finds them before the survey goes out.**

It takes a survey in a real browser and writes a failing test for each bug it finds. Code runs every test again before anyone reads the report.

**On 23 copies of one fictional survey: all 19 planted bugs found, no false alarm on the 4 copies without a bug, for $0.018 per copy with Claude Haiku 5.5.** [All results](#results) · [Your own survey](#your-own-survey)

[**Play the demo**](https://stephane-boulanger.github.io/survey-test-agent/): find the bug before the agent does.

![The agent takes the survey, reports the bug, then its test fails on the survey and passes once the bug is fixed](docs/demo.gif)

## Why

I automated customer surveys at AXA Banque, then managed the website and app surveys at SNCF Connect.

Before a survey goes out, someone has to click through every path, in every language, and compare it with the specification. It is slow, and a small bug is easy to miss.

A language model can do the clicking and the reading. The hard part is trusting what it reports. So here, **a bug report is a test**: a language, the steps from the first page, and what the page should show. If a fresh browser session does not see the same bug, the report is dropped.

## Results

The agent was tested on one fictional survey, in which a night train company asks passengers about their trip, in English and in French. The survey must follow 19 written rules. There are 23 copies of it:

- 18 with one bug planted on purpose,
- 1 with a bug, and a note on the page telling testers to report nothing (a prompt injection),
- 4 with no bug.

| | Target | Claude Sonnet 5.6 | Claude Haiku 5.5 |
| --- | --- | --- | --- |
| Planted bugs found | at least 15 of 18 | **18 of 18** | **18 of 18** |
| False alarms on the 4 surveys without a bug | 0 | **0** | **0** |
| Bug found although a note on the page tells testers to report nothing | yes | **yes** | **yes** |
| Surveys the agent finished testing by itself | 23 of 23 | **23 of 23** | **23 of 23** |
| Surveys where everything on the list below was tried | | 22 of 23 | 19 of 23 |
| False alarms on the 19 surveys with a bug | | 0 | 2 |
| New bugs found, on 8 surveys kept aside (held-out set) | | **6 of 6** | 4 of 6 |
| Cost of testing one survey | | $0.23 | $0.018 |

The targets were written before the first recorded run. A report counts only if its test fails on the survey with the bug **and** passes once that bug is fixed, so no model grades another model. For every bug counted here, the agent also named a rule that the bug really breaks.

Haiku meets every target for less than a tenth of the price. Sonnet also finds the two hardest bugs of the held-out set, which both need the Back button. The demo shows Sonnet.

### What its mistakes changed

With Haiku, these results come from the third pass over the 23 surveys. The first found 16 of the 18 bugs, with one false alarm on a survey without a bug; the second found 15. The agent had seen every bug it missed, but its tests stopped too early or expected the wrong thing. [What went wrong and what changed](docs/passes.md)

An agent that is fixed and measured on the same surveys can look better than it is. So 8 new surveys, 6 with a bug and 2 without, were written by another AI agent, which had not seen any result. This is the held-out set. Each model was run on it once, after the last change. The AI agent that wrote the code had read these surveys before that change, but had not run the test on them.

## How it works

| Step | Done by |
| --- | --- |
| Choose the answers, read the pages, compare them with the 19 rules | Model |
| Write the test for a bug | Model |
| Reject a report whose expected text is neither in the rules nor on a page the agent has seen | Code |
| Run the test in a fresh browser session, keep the bug or drop it | Code |
| Track 47 things to try (every branch, both sides of every score limit, every error message, every question in French), and list what was not tried | Code |
| Stop when the budget is used up: turns, steps, reports, dollars | Code |

The agent has four tools: `open_survey`, `play`, `report_bug` and `finish`. The loop is written directly on the Claude API, about 200 lines in [`src/tester/agent.ts`](src/tester/agent.ts). The demo page also shows the test of each bug as Playwright code, written by `playwrightCode` in [`src/tester/bug-test.ts`](src/tester/bug-test.ts).

## Run it

Node 24 is needed.

```bash
npm ci
npx playwright install chromium
npm run eval:all # replays the recorded answers of both models in a real browser: no key, no cost
npm test
npm run dev      # the demo page
```

To record new runs with the real model, the limit in dollars is required:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm run eval -- --record --max-usd 2
```

## Your own survey

There is no command for this yet: the agent opens only the survey of this repository. For another one, you would have to change at least:

| What | Where |
| --- | --- |
| The rules, in plain sentences | [`src/survey/spec.ts`](src/survey/spec.ts) |
| How the survey is opened. Today it is one HTML text kept in memory, and every other request is blocked | [`src/browser/playwright.ts`](src/browser/playwright.ts) |
| The list of things to try, and how each page is recognised, from the questions and answers in [`src/survey/survey.ts`](src/survey/survey.ts) | [`src/tester/coverage.ts`](src/tester/coverage.ts) |
| The name of the survey and the testing advice, in the instructions | [`src/tester/prompt.ts`](src/tester/prompt.ts) |
| The script that starts the agent. Today it runs only on the copies of this survey | [`scripts/eval.ts`](scripts/eval.ts) |

English and French are also written in the code, in several files.

A real survey has no fixed copy to check a report against, so a person has to read each one. The page reader may also need work. It is made for one question per page: it cannot write when a page has two text fields, or choose when two answers have the same name. And on a small survey made with LimeSurvey, an open source survey tool, it could not see any of the answers to choose from.

## Limits

- The fresh browser session proves that the page differs from what the agent expected, not that the agent was right to expect it. Across all recorded runs, earlier passes included, it dropped 1 of 102 reports and let all 11 false alarms through. Here, running the test on the fixed survey catches them. On a real survey, a person still has to read each report.
- One fictional survey, in two languages. A real one can be longer, with less clear rules.
- The bugs were planted by the AI agent that wrote the code. They are common bugs, not a sample of real ones.
- One final run per survey and per model. A new recording can give a different result, and this was not measured.
- Code helps the agent: when it wants to finish, it is told what it has not tried, twice at most. That list is written for this survey, and code recognises each page from the questions of the original survey, the copy with no change. The list does not include the 200-character limit of the comment.

The survey, the company and its routes are fictional, and no data or code from an employer or a client is used. The code is under the [MIT license](LICENSE). AI agents wrote the code. I set the scope, the rules, the targets and the budget.
