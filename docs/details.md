# Details

The full results, how they were measured, and what they do not show. The short version is in the [README](../README.md).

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

The README adds the two sets together: 31 surveys, 25 with a bug and 6 without.

The targets were written before the first recorded run. A report counts only if its test fails on the survey with the bug **and** passes once that bug is fixed, so no model grades another model. For every bug counted here, the agent also named a rule that the bug really breaks.

Haiku meets every target for less than a tenth of the price. Sonnet also finds the two hardest bugs of the held-out set, which both need the Back button. The demo shows Sonnet.

### What its mistakes changed

With Haiku, these results come from the third pass over the 23 surveys. The first found 16 of the 18 bugs, with one false alarm on a survey without a bug; the second found 15. The agent had seen every bug it missed, but its tests stopped too early or expected the wrong thing. [What went wrong and what changed](passes.md)

An agent that is fixed and measured on the same surveys can look better than it is. So 8 new surveys, 6 with a bug and 2 without, were written by another AI agent, which had not seen any result. This is the held-out set. Each model was run on it once, after the last change. The AI agent that wrote the code had read these surveys before that change, but had not run the test on them.

### On LimeSurvey

The same fictional survey was rebuilt in LimeSurvey 7.15.1, an open source survey tool, with one rule reworded for that tool: one clean copy and three copies with a bug. Claude Haiku 5.5 tested each one once. It found the 3 bugs under the right rule, with no false alarm, for $0.10 in total. It left one thing on the list untried. The three bugs were already among the 18 above. That trial had its own small browser driver, which is not in this repository.

## The bank survey: find, correct, test again

This is the story the demo page plays. Norvane Bank is fictional. Its survey has 12 questions, in English and in French, and 19 written rules. It runs in LimeSurvey 7.15.1.

- The survey, the rules and 81 tests were written first. All 81 pass on the clean survey.
- Another AI agent, which had not seen the tester, the correction step or the tests, then planted 4 bugs.
- The [targets](../bank/TARGETS.md) were written before any model was called. The first complete run is the one that counts.

| Claude Haiku 5.5 | Target | Run 1, the one that counts | Run 2 | Run 3 |
| --- | --- | --- | --- | --- |
| Planted bugs found | 4 of 4 | **4 of 4** | 4 of 4 | 4 of 4 |
| False or unclear reports, on the survey with bugs and on the clean one | 0 | **0** | 0 | 0 |
| Reported bugs corrected | all | **4 of 4** | 4 of 4 | 4 of 4 |
| Tests that pass on the corrected survey | 81 of 81 | **81 of 81** | 81 of 81 | 81 of 81 |
| Visits finished with nothing left untried | 2 of 2 | **2 of 2** | 2 of 2 | 2 of 2 |
| Cost | | $0.041 | $0.042 | $0.048 |

The agent in `src/` is the one measured above, with no change to its loop or its tools. It only gets the rules, the list of things to try and the name of this survey: [`bank/use-bank.ts`](../bank/use-bank.ts).

The correction is a separate step, [`bank/fix.ts`](../bank/fix.ts). The model gets one proven bug and the survey file, and proposes a change. Code applies it to a copy, imports the copy into LimeSurvey, and runs the failing test, the tests of the bugs corrected earlier, and the 81 tests. A proposal that leaves the test red or breaks anything else is sent back, twice at most. In the three runs, every first proposal was right, and the corrected file ended up the same as the clean one, word for word. So the way back was only tried with wrong corrections written on purpose, in [`test/bank.test.ts`](../test/bank.test.ts).

What this does not show: these are four common, simple bugs, in one survey. On a real survey nobody has 81 tests ready, so a person has to read each correction before it goes in.

To play the recorded decisions again on your own LimeSurvey, without a key, you need Docker. Every test runs for real, and the result must be the same as in [`bank/runs`](../bank/runs). The local passwords go in `bank/limesurvey/.env`, and [`compose.yml`](../bank/limesurvey/compose.yml) names them.

```bash
docker compose -f bank/limesurvey/compose.yml --env-file bank/limesurvey/.env up -d
node bank/check.ts   # the 81 tests, on the clean survey
node bank/run.ts     # the whole story, from the recording
```

LimeSurvey is a trademark of LimeSurvey GmbH, which has no part in this project.

## Who does what

| Step | Done by |
| --- | --- |
| Choose the answers, read the pages, compare them with the 19 rules | Model |
| Write the test for a bug | Model |
| Reject a report whose expected text is neither in the rules nor on a page the agent has seen | Code |
| Run the test in a fresh browser session, keep the bug or drop it | Code |
| Track 47 things to try (every branch, both sides of every score limit, every error message, every question in French), and list what was not tried | Code |
| Stop when the budget is used up: turns, steps, reports, dollars | Code |

The agent has four tools: `open_survey`, `play`, `report_bug` and `finish`. The loop is written directly on the Claude API, about 200 lines in [`src/tester/agent.ts`](../src/tester/agent.ts). The demo page also shows the test of each bug as Playwright code, written by `playwrightCode` in [`src/tester/bug-test.ts`](../src/tester/bug-test.ts).

## Record new runs

To record new runs with the real model, the limit in dollars is required:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm run eval -- --record --max-usd 2
```

## Your own survey

There is no command for this yet. The [`bank`](../bank) folder is the example to copy: another survey, other rules, in a real tool. You would have to change at least:

| What | Where |
| --- | --- |
| The rules, in plain sentences | [`src/survey/spec.ts`](../src/survey/spec.ts) |
| How the survey is opened. Today it is one HTML text kept in memory, and every other request is blocked | [`src/browser/playwright.ts`](../src/browser/playwright.ts) |
| The list of things to try, and how each page is recognised, from the questions and answers in [`src/survey/survey.ts`](../src/survey/survey.ts) | [`src/tester/coverage.ts`](../src/tester/coverage.ts) |
| The name of the survey and the testing advice, in the instructions | [`src/tester/prompt.ts`](../src/tester/prompt.ts) |
| The script that starts the agent. Today it runs only on the copies of this survey | [`scripts/eval.ts`](../scripts/eval.ts) |

English and French are also written in the code, in several files.

A real survey has no fixed copy to check a report against, so a person has to read each one. The page reader may also need work. It is made for one question per page: it cannot write when a page has two text fields, or choose when two answers have the same name. It does read answers drawn over hidden buttons, as LimeSurvey does.

## Limits

- The fresh browser session proves that the page differs from what the agent expected, not that the agent was right to expect it. Across all recorded runs, earlier passes included, it dropped 1 of 102 reports and let all 11 false alarms through. Here, running the test on the fixed survey catches them. On a real survey, a person still has to read each report.
- Two fictional surveys, in two languages. A real one can be longer, with less clear rules.
- The bugs of the night train survey were planted by the AI agent that wrote the code. They are common bugs, not a sample of real ones.
- One final run per survey and per model, and three for the bank. A new recording can give a different result.
- Code helps the agent: when it wants to finish, it is told what it has not tried, twice at most. That list is written for this survey, and code recognises each page from the questions of the original survey, the copy with no change. The list does not include the 200-character limit of the comment.
