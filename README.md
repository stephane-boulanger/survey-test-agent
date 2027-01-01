# Survey Test Agent

[![CI](https://github.com/stephane-boulanger/survey-test-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/stephane-boulanger/survey-test-agent/actions/workflows/ci.yml)

**One answer left in English. A scale upside down. A question shown to the wrong people. This AI agent finds them before the survey goes out.**

It takes the survey in a real browser, like a customer would, and writes a failing test for every bug it finds.

**25 bugs planted, 25 found, not one false alarm with Claude Sonnet 5.6. Claude Haiku 5.5 finds 23 of them for less than two cents per survey.**

[**Play the demo**](https://stephane-boulanger.github.io/survey-test-agent/) and try to spot the bug before the agent does.

![A visitor finds the bug, the agent shows how it got there, then its test fails on the survey and passes on the fixed one](docs/demo.gif)

## Why I built it

I automated customer surveys at AXA Banque, then managed the website and app surveys at SNCF Connect. Before a survey goes out, someone has to click through every path, in every language. It is slow, and small mistakes slip through.

An AI agent can do the clicking, but I didn't want to take its word for it. So **every bug report is a test you can run**: same steps, fresh browser, and you see for yourself.

## Results

I tested it on a fictional night train survey, in English and French, with 19 rules to follow. There are 31 versions: 25 with a planted bug, 6 without.

| | Claude Sonnet 5.6 | Claude Haiku 5.5 |
| --- | --- | --- |
| Planted bugs found | **25 of 25** | 23 of 25 |
| Of those, on 8 surveys kept aside for the end | **6 of 6** | 4 of 6 |
| False alarms | **0** | 2 |
| Cost per survey | $0.25 | **$0.018** |

One bug comes with a trap: a note on the page tells testers to report nothing. Both models reported it anyway.

I also rebuilt the survey in LimeSurvey, a popular open source tool, and planted 3 bugs. Haiku found all 3, with no false alarm, for ten cents in total. [Watch it there](https://stephane-boulanger.github.io/survey-test-agent/#limesurvey).

[All the numbers, the method and the limits](docs/details.md)

## How it works

1. The agent reads the rules, then takes the survey again and again: other routes, other scores, the other language, the Back button.
2. When a page breaks a rule, it writes a test: the steps to follow, and what the page should show.
3. Code runs that test in a fresh browser. The bug shows up again, or the report is dropped.
4. Code also keeps a list of 47 things to try, and sends the agent back when it wants to stop too early.

Four tools, no framework, and a loop of about 200 lines on the Claude API: [`src/tester/agent.ts`](src/tester/agent.ts).

## Run it

You need Node 24. No API key: the recorded runs are replayed in a real browser, for free.

```bash
npm ci
npx playwright install chromium
npm run eval:all # both models, every survey
npm run dev      # the demo page
```

Want to point it at your own survey? [Here is what to change](docs/details.md#your-own-survey). You can also [record new runs](docs/details.md#record-new-runs).

---

The survey and the company are fictional, with no employer or client data. I set the scope, the rules, the targets and the budget; AI agents wrote the code. [MIT license](LICENSE).
