# Finished fixes left on old pull requests

## Objective

Six finished fixes that never reached main work on today's code.

## Scope

The files that these branches change:

| Order | Pull request | Branch on origin | Fix | Conflicts today |
| --- | --- | --- | --- | --- |
| 1 | 516 | `fix/proj-1104-failed-worker-leaves-its-workt` | Remove empty worker worktrees and reuse their branches | `worktree.test.ts` |
| 2 | 533 | `fix/proj-1112-worker-prompts-passed-on-the-c` | Worker prompts through a private file on stdin, not in the process list | `launch-recipe.ts` and two tests |
| 3 | 534 | `fix/proj-1114-fleet-board-shows-every-claim` | The real status of each claim on the board | Two tests |
| 4 | 538 | `fix/proj-1119-codex-sign-in-shared-across-ma` | Detect a Codex sign-in revoked by sharing it across machines | `account-refusal.ts`, `launch/exit.ts`, `usage-command.ts` |
| 5 | 537 | `fix/proj-1120-worker-checks-miss-tests-for-c` | Related tests for changed code in worker checks | `cli.ts` |
| 6 | 526 | `fix/proj-1097-codex-usage-readings-disagree` | Explain a reached limit with its reading | `fleet-command.ts` |

## Requirements

- Work through them in this order, one at a time. For each, read the description with `gh pr view <number>` and the diff from its merge base: `git diff origin/main...origin/<branch>`.
- Bring it into the working tree with `git diff origin/main...origin/<branch> | git apply -3`, and resolve what conflicts. Then unstage, so that all changes are plain working tree changes.
- Main has changed since 20 December. Where main now does the same in another way, keep main's way and add only what is missing. When nothing is missing, change nothing and say so.
- Leave out plan folders and reports that came with a branch, and tests that main removed on purpose.
- Finish one with its tests before you start the next. If usage runs short, the finished ones must stand on their own.
- The branches named `wip/conflict-pr…` hold unfinished attempts by others. You may read them. Do not change them.

## Constraints

- Do not commit, push, stash, switch branches, merge or start agents. The orchestrator commits after a review.
- No compatibility paths, second lists or version fields.
- Follow the testing rules in `.agents/rules/code`. Write only tests that catch a realistic mistake, and never weaken one to make it pass.
- Claude Duet and other workers change this repository at the same time. Keep each change small and local, and do not reformat or move other code.
- For 533: the prompt file is readable by its owner only, and is removed after the start, also when the start fails.

## Out of scope

Pull requests 506, 509, 510, 513 and 574. Phases 1 and 2 change the same code.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change. Run packages that do not depend on each other at the same time.
- Typecheck of each package you touch, with `NODE_OPTIONS=--max-old-space-size=4096`.
- The report has one row for each pull request: what was taken, what main already had, and the tests that ran.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/17-finished-fixes-left-on-old-pull-requests.md`, with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
