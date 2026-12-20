# T3 workers launch without their delegation token

Issue: PROJ-1091. Base: `feat/t3-launch-path`. Branch: `fix/proj-1091-t3-workers-launch-without-thei`. Pull request into: feat/t3-launch-path (PR #496); PR into that branch.

## Issue

The T3 thread-launch tool takes no environment, so T3 workers never receive the per-Execution delegation token that launch preparation issues.

## Summary
After PROJ-1071 (PR for feat/t3-launch-path), T3 launches run the shared launch steps in cli/src/daemon/launch/, including issueLaunchToken and buildWorkerEnv. The T3 MCP tool t3_thread_launch has no environment parameter, so the child environment (PROJECTS_* variables and the delegation token) is built and validated but never reaches the worker.

## Expected behaviour
A T3 worker gets the same PROJECTS_* environment and delegation token as a Rex or process worker, so it can report and keep presence under its own Execution.

## Actual behaviour
The token is issued and refreshed, then unused; the worker uses T3's own MCP transport and identity.

## Acceptance criteria
- [ ] T3 receives the worker environment through a supported channel (a T3 tool parameter, an env file T3 reads, or a Projects-side binding).
- [ ] A T3 worker files its Execution Report under its own Execution.
- [ ] If no channel exists, the launch stops issuing a token it cannot deliver.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1091`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/25-t3-workers-launch-without-their-delegation-token.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
