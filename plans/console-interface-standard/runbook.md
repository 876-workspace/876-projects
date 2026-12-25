# Runbook: Console interface standard in Projects

Integration branch: `feature/console-interface-standard`, from 876-projects `0cefd9fd2`. Each phase has its own branch, `feature/console-interface-standard-NN-<slug>`, and one pull request into the integration branch. One pull request goes to `main` after Phase 16.

## Status

| Phase | Issue | Worker | Starts after | Status |
| --- | --- | --- | --- | --- |
| 1 Colours, sidebar and table look | PROJ-1295 | Gemini Neon high | None | Not started |
| 2 Adaptive layer sync | PROJ-1296 | Gemini Neon high | 1 | Not started |
| 3 List view contract and API | PROJ-750 | Codex Sol medium; Sonnet high if Codex is still out | None | Not started |
| 4 View heading and filters | PROJ-861 | Gemini Neon high | 2, 3 | Not started |
| 5 Table controls | PROJ-1297 | Codex Sol medium | 2, 3 | Not started |
| 6 Issue lists | PROJ-753 | Codex Sol medium | 4, 5 | Not started |
| 7 Planning lists | PROJ-1298 | Codex Sol medium | 6 | Not started |
| 8 Delivery lists | PROJ-1299 | Codex Sol medium | 6 | Not started |
| 9 Customer, time and intake lists | PROJ-1300 | Gemini Neon high | 6 | Not started |
| 10 Settings lists and removals | PROJ-1301 | Gemini Neon high | 7, 8, 9 | Not started |
| 11 Record pages | PROJ-865 | Codex Sol medium | 6 | Not started |
| 12 Activity timeline | PROJ-864 | Gemini Neon high | 2 | Not started |
| 13 Phone shell | PROJ-863 | Gemini Neon high | 10 | Not started |
| 14 Shared controls | PROJ-1302 | Gemini Neon high | 2 | Not started |
| 15 Home layout | PROJ-859 | Codex Sol medium | 2 | Not started |
| 16 Comparison and checks | PROJ-1303 | Sonnet high | 1 to 15 | Not started |
| 17 Guides | PROJ-1304 | Gemini Neon | 16 and the merge | Not started |

Worker names are first choices. Read live quota before each launch. One session per Claude account at a time.

## Machines, read 2026-12-25 00:35 to 00:44 UTC

| Machine | Workers | Memory free | Use |
| --- | --- | --- | --- |
| powerhouse | 5 to 7 of 14 | 20 to 22 GB | Workers and heavy checks. Load was 31 on 16 cores, so two more workers at most while the test runs of other plans continue |
| burst | 5 of 5 at 00:34 and 00:43, none at 00:38 | 26 to 30 GB | Claude only, signed in as claude4. Suited to checks. Another orchestrator uses it in bursts |
| hz-main | 1 of 3 | 3 GB | No workers and no typecheck |

| Account | Left | Note |
| --- | --- | --- |
| agy3 (Google AI Pro) | 99% weekly | On powerhouse |
| agy2 | Unclear | The readings disagree: 99% left, and sign-in needed. Test before use |
| claude2 | 73% of five hours, 97% weekly | On powerhouse |
| claude3 | 29% of five hours | Past the 70% line; nothing new |
| claude4 | 81% of five hours | Runs the orchestrator; no workers |
| Grok | 29% weekly until 2026-12-31 | Used by the test-suite plan |
| Codex | None until 2026-12-26 21:58 UTC | Takes the API and list phases after that |

## Each phase

1. Read the board and quota. Merge `origin/main` into the integration branch.
2. Create the worktree under `/root/wt`, on powerhouse, from the integration branch. Launch with `eight76 delegate --brief <id> --cwd <worktree>`.
3. Watch the worker until it exits.
4. Read the report and `git diff --stat`, then the risky files. For copied files, compare with Console at the pinned commit.
5. Run the Brief's checks. Commit, open the pull request, move the Issue to In review, merge, and move it to Done.
6. Update this table and the plan, and import again. Remove the worktree and branch.

## Owner reviews

- After Phase 2: screenshots of colours, sidebar and tables beside Console.
- After Phase 6: the Issues list in full. Phases 7 to 10 repeat it.

## Release

1. Tell the loading plan's orchestrator and the Projects release owner (D09).
2. Back up the Projects database. Apply the migrations.
3. Run `copy-list-views.ts` as a dry run, read its list of rows it cannot convert, then run it with `--apply` and compare counts. Do the same for the Phase 15 script.
4. Build the 876 hosted provider against the new SDK. Raise the pin in 876 if it changed.
5. Deploy the API, then the web app, once.
6. Check: a saved view from before the release opens, a default view still applies, and Issues, Projects and Runs load.
7. Rows left in `projects_saved_views` for the four list types are deleted later, in their own approved step.

To go back, deploy the previous release. The new table does not affect it, and the old rows are still there.

## Records to settle

- PROJ-862 and PROJ-869 close with Phase 13.
- Pull requests 311 and 483 close when Phase 6 merges.
- PROJ-902 is still To do although its eight phases are Done. Phases 2, 6 to 10 and 13 finish what it left.
