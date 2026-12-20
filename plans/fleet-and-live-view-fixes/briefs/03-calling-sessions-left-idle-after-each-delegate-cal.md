# Calling sessions left idle after each delegate call

Issue: PROJ-1081. Base: `main`. Branch: `fix/proj-1081-calling-sessions-left-idle-aft`. Pull request into: `main`.

## Issue

Every eight76 delegate call starts a new calling session titled after the Brief, and each stays idle in the live view after the launch.

## Summary
Each `eight76 delegate` call prints "starting a calling session…" and creates a new top-level session titled after the Brief. The session never ends, stays "idle" in the live view, and is not the orchestrator that ran the command.

## Steps to reproduce
1. From an orchestrator, run `eight76 delegate --brief <briefId> --issue <key> --profile <p>` several times (for example after refusals).
2. List sessions with `projects_read session list`.

## Expected behaviour
- `delegate` attaches the launch to the caller's existing orchestrator session (from the hook or `PROJECTS_EXECUTION_ID`).
- If it must create a calling session, that session ends when the command returns, and a failed or refused launch leaves nothing behind.

## Actual behaviour
2026-12-20, one orchestrator launching PROJ-1064 and PROJ-1068 left these idle sessions:
- `agex_01a2940be534…`, `agex_01a2940c6230…`, `agex_01a2940d2894…`, `agex_01a2940dde5c…`, all titled "Launch owner outside the launcher".
- `agex_01a29411f3da…` "Leftover process cleanup for Rex workers".
Each carries the whole Run's 13 steps and an attempts list `[1..12, 1, 2, 3, 1]`. The real worker sits under one of them, not under the orchestrator.
Earlier the same day, failed launch attempts left calling sessions `agex_01a293b7f4b8…`, `…b7fb77…`, `…b9089b…`, `…b90cc3…`, `…ba8c6b…`, `…bc3be2…` that had to be ended by hand with `eight76 cancel` ("ended on the server (no daemon owns it)").

## Impact
The live view fills with idle rows that look like stalled agents; the real orchestrator is missing; cleanup needs manual `eight76 cancel` calls.

## Environment
powerhouse and hz-main, eight76 build 8b3cb440a, Projects Cloud.

## Acceptance criteria
- [ ] `delegate` reuses the caller's session when one exists.
- [ ] A calling session it creates ends when the command exits, whatever the result.
- [ ] A refused or failed launch leaves no running or idle session.
- [ ] The worker's parent is the orchestrator's session.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1081`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/03-calling-sessions-left-idle-after-each-delegate-cal.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
