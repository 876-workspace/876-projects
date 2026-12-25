# Finished fixes left on old pull requests

## Summary

All six fixes are in the working tree as uncommitted changes on top of main. Each one needed something: none was already on main in full.

## Changes

| Pull request | Taken | What main already had, or what changed on the way | Tests |
| --- | --- | --- | --- |
| 516, empty worker worktrees | All of it | Added: a clean worktree that a live process works in is never removed. The branch would have removed a running worker's worktree before its first write. | `cleanup.test.ts`, `worktree.test.ts`: 42 passed |
| 533, prompts on stdin | All of it, over main's `omitModelFlag` | Added: the prompt file is removed when a start fails (Rex, daemon, recipe, offline launch), and the age sweep keeps prompt files for 7 days, because a queued launch can outlast the 6 hour limit. | Prompt, delegation, recipe, offline, native, Rex, restart and engine tests |
| 534, claim status on the board | State and age of each claim, cleanup candidates chosen before the 200 row limit | Main's one-minute cron already reconciles sessions and main no longer does so from reads, so the reconcile on board read and its test were left out. Added: quiet cloud agent sessions are kept out of the cleanup batch. | Delivery, execution request and claim tests: 96 passed. SDK: 5 passed. Fleet board: 14 passed |
| 538, shared Codex sign-in | Revoked token message, doctor check, setup and README text, one warning line in quota | Main already records sign-in refusals per install, so that stays. The message is added to it. | Account, usage, classify, launch, doctor, integration and machines tests |
| 537, related tests in worker checks | `eight76 check --changed` and the worker instruction | The instruction now says "in a pnpm workspace", because the command fails elsewhere. | `check.test.ts`, `worker-prompt.test.ts`, `cli.test.ts`: 26 passed |
| 526, explain a reached limit | All of it | Fitted into main's one row per provider account. | Limit explanation, fleet command and fleet board tests: 41 passed |

Plan folders and reports from the branches were not brought in.

## Changed files

`git status --short` lists them. New source files: `cli/src/harnesses/worker-prompt-input.ts`, `cli/src/check.ts`, `cli/src/daemon/limit-explanation.ts`, each with its test.

## Verification

| Check | Result |
| --- | --- |
| Typecheck of cli, sdk, apps/api and agent-runtime, by the orchestrator | Passed |
| Changed CLI test files | 221 passed, 3 failed |
| Changed API test files | 52 passed |
| The failing CLI files again, beside main | 2 failed here, 5 on main; the same 2 fail on main |

## Deviations

- The API typecheck ran out of memory at 4 GB and was run with 8 GB.
- Tests were run with the `PROJECTS_*` variables of the worker session removed where they change results.

## Known limitations

- A queued launch that has no process yet still has a clean worktree. A second launch that names the same branch removes it.
- Prompt transport on Windows and real provider turns for Claude, Codex, agy and OpenCode were not run.
- A prompt for a remote Rex machine would stay on this machine. No caller starts a remote Rex launch today.
- The cleanup query in `releaseLapsed` was not run against a real database.
- A CLI with this change needs an API with this change to read the Fleet board, so deploy the API first.
- The shared sign-in check compares links and file times. It does not compare tokens.
- Limit explanations list every Execution on the harness, because an Execution records no account.
