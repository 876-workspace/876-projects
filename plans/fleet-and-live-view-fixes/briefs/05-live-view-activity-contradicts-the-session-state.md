# Live view activity contradicts the session state

Issue: PROJ-1083. Base: `main`. Branch: `fix/proj-1083-live-view-activity-contradicts`. Pull request into: `main`.

## Issue

A running worker shows Waiting for the next prompt, and ended sessions keep their last activity such as Editing layout.tsx.

## Summary
The activity line contradicts the session state: a worker that is busy shows "Waiting for the next prompt", and sessions that have ended keep their last live activity.

## Steps to reproduce
1. Launch a Claude worker with `eight76 delegate` (stream-json, `claude -p`).
2. While it edits files, list sessions; after other sessions end, list again.

## Expected behaviour
- A running worker shows what it is doing now (tool, file, command), or "unknown" when there is no fresh signal.
- An ended session shows no live activity; its last activity moves to history.

## Actual behaviour (2026-12-20)
- `agex_01a2940de20b…` (claude4 worker on PROJ-1064, pid 1260647 on powerhouse, actively editing `cli/src/daemon/launch/*`) shows state `active`, activity "Waiting for the next prompt" for its whole run.
- Ended sessions still show live activity: `agex_01a293f55a6f…` "Editing layout.tsx", `agex_01a293f50ee8…` "Running a command", `agex_01a293eb0a87…` and `…e92e11…` "Working on a new prompt" (both ended `crashed`), `agex_01a293e56206…` "Running a command" (ended `canceled`).

## Impact
The owner cannot tell a working agent from an idle one, which is the main question the live view answers ("unknown is not idle", plan principles).

## Likely cause (to confirm)
Activity comes from hook events (`UserPromptSubmit`/`Stop`), which headless `claude -p` stream-json workers do not fire in the same way; nothing clears activity when the Execution ends.

## Acceptance criteria
- [ ] A stream-json worker's activity follows its tool events.
- [ ] Ending an Execution clears its live activity.
- [ ] No fresh signal shows "unknown", never "waiting".

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1083`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/05-live-view-activity-contradicts-the-session-state.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
