# Independent orchestrators in the live view

Phase 3 · Claude Sonnet, high effort · Issues: PROJ-1205 · Branch: `fix/independent-orchestrators` from `main` · Report: `plans/projects-api-compute/reports/03-independent-orchestrators-report.md`

Work in `/root/wt/pc-live` on the machine `powerhouse`, a checkout of `876-projects`. Do not commit, push, deploy or touch another worktree. Read that repository's `AGENTS.md`. Earlier work on the same subject: `plans/workers-request-efficiency` and `plans/catalog-sync-and-request-volume`. Two other workers share this plan: keep to your own directories. Use at most 4 parallel processes.

## If the work was started before you
An earlier worker may have stopped at its usage limit. Uncommitted changes in this worktree are that worker's, for this Brief. Read them first, keep what is right, and carry on.

## Objective
An orchestrator launched to work on its own appears at the top level of the live view, the fleet board and the claims, whichever session launched it.

## Current code
- The Claude Code hook adds `export PROJECTS_PARENT_SESSION=…` to every shell command (`cli/src/integration/hook-run.ts`, around line 2069).
- `cli/src/daemon/offline-executions.ts` (line 103), `run-command.ts` (line 745) and `resume.ts` use it as the parent when none is given. `sdk/src/agent-lineage.ts` maps it to an execution.
- `cli/src/daemon/reparent-command.ts` moves a session only under another one.
- Observed on 2026-12-23: `agex_01a2a4175c9573e4970686b57ad6b26b` had `role: orchestrator`, `depth: 1` and the launching session as `parentId`, though it was launched with `--role orchestrator` and no `--parent`.

## Requirements
1. `eight76 delegate` and `eight76 run` take `--independent`. The launch has no parent, ignores the inherited environment, and records who launched it as information only. It cannot be combined with `--parent`.
2. `--role orchestrator` without `--parent` and without `--independent` keeps today's nesting, and prints one line that says so and names the option.
3. `eight76 reparent <id> --independent` moves a running session, with its own workers, to the top level. The same owner check as today.
4. The MCP `delegate.start` workflow has the same choice.
5. The live view, `eight76 fleet board`, `eight76 children` and the claims agree: an independent orchestrator is a root, with "Launched by" and the other session. A nested orchestrator is marked as an orchestrator and not shown like a worker. Use the components and spacing the live view already has; add no new visual style.
6. Ending, finalizing or losing the launching session does not end an independent one, and finalizing the launcher's Run does not touch the other's Run or claims.
7. Slot limits and quota checks count it as today.

## Tests
Launch from a shell with the variable set, with each option; reparent with children; a session of another owner; ending the launcher; the board and the live view with one root of each kind.

## Verification
The tests of the packages you changed and `tsc --noEmit` in each. Report each command with its exit code.

## Out of scope
Performance (Phases 1 and 2), and orchestrators that never appear at all (PROJ-1080); note what you learn about it.

## Deliverables
Code, tests, a migration only if one is needed, and the report.
