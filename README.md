# Survey Test Agent

[![CI](https://github.com/stephane-boulanger/survey-test-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/stephane-boulanger/survey-test-agent/actions/workflows/ci.yml)

**One answer left in English. A scale upside down. A question shown to the wrong people. This AI agent finds them before the survey goes out.**

It takes the survey in a real browser, like a customer would. For every bug it finds, it writes a failing test, corrects the survey, and runs the same test again.

**4 bugs planted in a fictional bank's survey: 4 found, 4 corrected, no false alarm. Three minutes of Claude Haiku 5.5, four cents.**

[**Watch the whole story**](https://stephane-boulanger.github.io/survey-test-agent/) in 90 seconds, then try to spot a bug before the agent does.

![The agent takes the survey, finds a scale upside down, writes a test that fails, corrects the survey, and the same test passes](docs/demo.gif)

## Why I built it

I automated customer surveys at AXA Banque, then managed the website and app surveys at SNCF Connect. Before a survey goes out, someone has to click through every path, in every language. It is slow, and small mistakes slip through.

An AI agent can do the clicking, but I didn't want to take its word for it. So each bug comes with a test anyone can run: same steps, fresh browser, and you see for yourself.

## Results

The fictional bank survey runs in LimeSurvey, a popular open source survey tool. After each correction, code runs 81 tests written before the bugs were planted. All 81 pass at the end. I ran it three times, with the same result each time.

Before that, I tested the agent on 31 versions of a night train survey: 25 with a planted bug, 6 without. **25 bugs planted, 25 found, not one false alarm with Claude Sonnet 5.6.**

| | Claude Sonnet 5.6 | Claude Haiku 5.5 |
| --- | --- | --- |
| Planted bugs found | **25 of 25** | 23 of 25 |
| Of those, on 8 surveys kept aside for the end | **6 of 6** | 4 of 6 |
| False alarms | **0** | 2 |
| Cost per survey, average of the 31 | $0.25 | **$0.018** |

On one survey, a note on the page tells testers to report nothing. Both models reported the bug anyway.

[All the numbers, the method and the limits](docs/details.md)

## How it works

1. The agent reads the rules, then takes the survey again and again: other routes, other scores, the other language, the Back button.
2. When a page breaks a rule, it writes a test: the steps to follow, and what the page should show.
3. Code runs that test in a fresh browser. The bug shows up again, or the report is dropped.
4. Code also keeps a list of things to try, and sends the agent back when it wants to stop too early.
5. For each bug, a second step proposes a change to the survey file. Code applies it to a copy, runs the failing test, then the whole series. If anything else breaks, the change is sent back: [`bank/fix.ts`](bank/fix.ts).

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

A personal project. The surveys and the companies are fictional, with no employer or client data. I set the scope, the rules, the targets and the budget; AI agents wrote the code. [MIT license](LICENSE).
