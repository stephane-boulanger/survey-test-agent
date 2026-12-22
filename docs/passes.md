# The three passes

A pass is one run over all 23 surveys. The agent was corrected after the first and the second. All three passes below used Claude Haiku 5.5. Claude Sonnet 5.6 was run on the final agent only.

| Pass | Found | What went wrong | What changed |
| --- | --- | --- | --- |
| [First](first-pass-haiku.md) | 16 of 18, 1 false alarm | It saw both missed bugs, but its tests stopped one page too early. It called a correct French sentence ungrammatical | The tool says where a test ends, a report can be replaced, and the instructions say that an unusual turn of phrase is not a bug |
| [Second](second-pass-haiku.md) | 15 of 18, no false alarm | It saw the three missed bugs, but its tests expected the wrong thing: a wrong selection, a wrong error message, and 91 characters where the text had 90 | The instructions are clearer on the first two, and code counts the characters |
| Final | 18 of 18, no false alarm | | |

False alarms in this table are those on the 4 surveys without a bug. On the 19 surveys with a bug there were 4 in the first pass, 4 in the second and 2 in the final one.

In the final pass, Haiku called the same French sentence ungrammatical once more, on a survey with a bug.
