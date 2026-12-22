# Land the ten finished fixes waiting in open pull requests

Phase 1 · Issue PROJ-1166 · Delivers PROJ-1081, 1084, 1085, 1086, 1097, 1104, 1112, 1114, 1119, 1120

## Objective

All ten fixes work together on one branch cut from current `main`.

## Current state

Each branch below holds one commit on an older `main`. An earlier attempt to merge `main` into each stopped with unresolved files; those attempts are in `/root/wt/conflicts/pr<N>` for reference only. Do not edit them.

| Order | Pull request | Branch on origin | What it does | Files that conflicted |
| --- | --- | --- | --- | --- |
| 1 | 509 | `fix/proj-1084-every-session-in-a-run-shows-a` | Leaves Run steps out of the session list | agent-session mapper, service tests |
| 2 | 510 | `fix/proj-1085-same-claude-code-session-liste` | Lists each agent once and links relaunches | agent-session tests |
| 3 | 513 | `fix/proj-1086-live-view-as-a-compact-orchest` | Serves a compact live view tree | agent-session service, cli.ts, MCP session tools, sdk index |
| 4 | 506 | `fix/proj-1081-calling-sessions-left-idle-aft` | Reuses the caller's session and ends refused workers | cli.ts, run-command.ts |
| 5 | 516 | `fix/proj-1104-failed-worker-leaves-its-workt` | Removes empty worker worktrees, reuses branches | worktree.test.ts |
| 6 | 533 | `fix/proj-1112-worker-prompts-passed-on-the-c` | Passes worker prompts through a private file | delegations.test.ts |
| 7 | 534 | `fix/proj-1114-fleet-board-shows-every-claim` | Shows each claim's real status | execution-request tests |
| 8 | 526 | `fix/proj-1097-codex-usage-readings-disagree` | Explains a reached limit with its reading | fleet-command.ts |
| 9 | 537 | `fix/proj-1120-worker-checks-miss-tests-for-c` | Runs related tests in worker checks | cli.ts |
| 10 | 538 | `fix/proj-1119-codex-sign-in-shared-across-ma` | Detects a Codex sign-in revoked by sharing | account-refusal, launch/exit, usage-command |

Main has since gained related fixes: #505, #507, #508, #511, #514, #517, #521, #522, #524, #525, #530, #532, #543 and #545. Read the ones that touch a conflicting file with `git show`.

## Requirements

1. For each row in order, read the pull request (`gh pr view <N>`, `gh pr diff <N>`), then apply its commit with `git cherry-pick --no-commit <commit>`. This is the one git command you may use to change the tree. If it leaves a cherry-pick or merge state, resolve the files and run `git cherry-pick --quit`, never `--abort` or `reset --hard`.
2. Resolve each conflict by keeping both behaviours. Where `main` already does what the pull request does, keep `main` and say so in the report. Where they disagree, keep the newer rule on `main` and adapt the pull request to it.
3. Run the pull request's own test files after each row, before starting the next.
4. 506 and #530 both decide which Issue a calling session is on. Keep #530's rule: a hooked caller never takes the Brief's Issue.
5. 516 deletes worktrees. Confirm with tests that it removes only worktrees 876 created, that have no uncommitted or unpushed work and no live process.
6. 533 handles worker prompts. Confirm the file is readable only by its owner and is removed after launch, including when the launch fails.
7. Review each fix as you apply it. Correct defects you find and list them in the report.

## Out of scope

Pull requests 297, 308, 311, 427, 441, 453, 454 and 483. Changes to `mcp/src/gateway/`, `delivery.run-finalize.ts` or `delivery.plan-import*.ts`, which other workers are editing.

## Verification

Every test file changed by the ten pull requests, the whole `apps/api/src/modules/agent-sessions` folder, `cli/src/daemon` tests for changed files, and the typecheck of all four packages.

## Constraints

- Work only in `/root/wt/proj-repairs-p1` on branch `fix/pending-fleet-and-session-fixes` (already checked out, dependencies installed). Edit and report; the orchestrator commits, pushes and merges.
- Reproduce each defect in a failing test before you change the code.
- Pre-launch: replace wrong code outright. Add no compatibility layers or version fields.
- Leave generated files alone unless the package script regenerates them. Do not start servers, deploy, or call the live service to change data. Do not start other agents.
- Run changed test files with `pnpm --filter <package> exec vitest run <files>`, one command at a time. Packages: `@876/projects-api`, `@876/projects-mcp`, `@876/agent-runtime` (cli), `@876/projects` (sdk). Typecheck each package you changed with `pnpm --filter <package> typecheck`; build the sdk first if types look stale.
- If a test fails, check whether it also fails on `origin/main` and record the result. Never delete or weaken a test to make it pass.
- Finish every item without stopping to ask. If one can't be done, finish the rest and say why in the report.
- Write plain English in text people read: full sentences, no internal nicknames.

## Deliverables

The changes, and `plans/agent-and-fleet-defect-repairs/reports/01-pending-fix-pull-requests.md` with: Summary, Changes (one entry per Issue with cause and fix), Changed files, Verification (table), Deviations, Known limitations.
