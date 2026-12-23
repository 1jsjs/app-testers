# How well do the testers find bugs?

Compares models and effort levels on the demo app, whose 11 bugs are known ([BUGS.md](../demo-app/BUGS.md)). One case is one persona trying the app once, through the same workflow as any run.

| | |
|---|---|
| Cases ([cases.json](cases.json)) | 20 personas on `demo-app`, 6 of them again on `demo-app-fixed`, the same app without the bugs |
| Bugs found (main score) | Of the bugs this persona's phone can show (`expect`), the share it reported. 176 bugs in all |
| False alarms | On the fixed app, how many of the 11 bugs were reported although they are gone |
| Completed | Did the agent finish and write both report files |
| Judge | Claude Opus 5.6 matches each finding to the 11 bugs ([bugs.json](bugs.json) says what counts). It sees neither the model nor the app version |
| Variants ([variants.json](variants.json)) | Sonnet 5.5 as it runs today, Haiku 5.5, Sonnet 5.6 at medium and at low effort |

`unsure` lists bugs that may or may not show on that phone. They are noted and not scored. Once the screenshots of a full round show which phones have them, change `cases.json` and run `rescore`: every variant is scored again by the same rule, with no new run. Real problems that are not among the 11 are counted apart (`other_reports`) and cost nothing.

## Run it

```bash
bun eval/check_apps.mjs                                       # one app has the 11 bugs, the other none
python3 eval/run_eval.py selftest                             # the judge, on reports with known answers
python3 eval/run_eval.py plan --variant baseline --reps 2     # what would start
python3 eval/run_eval.py approve                              # yours to run, after reading the harness
python3 eval/run_eval.py dispatch --variant baseline --reps 2 # starts it: uses your Claude plan
python3 eval/run_eval.py collect --variant baseline           # once the runs are done
python3 eval/run_eval.py review --variant baseline            # 30 verdicts of the judge to check by hand
python3 eval/run_eval.py compare
```

`dispatch` skips what already has a score or is still running, so the same command also runs again what failed. A run stopped by a usage limit, a broken phone or tap tool, another model than the one asked or a judge error is never a zero: it goes to `errors.jsonl`.

## What keeps the comparison fair

- Claude Code is pinned in the workflow (`CLAUDE_CODE_VERSION`), and models are named in full: `sonnet` can point to a newer model tomorrow.
- The bug list, the source of the apps and this folder are removed from the agent's machine before it starts.
- The two apps and the commit do not change between variants: `dispatch` refuses to run when a file that decides a score has changed since the last approval, or is not pushed.

One app and 11 bugs is a narrow test. It tells which model misses more of these bugs, not how good a report on your own app will be.
