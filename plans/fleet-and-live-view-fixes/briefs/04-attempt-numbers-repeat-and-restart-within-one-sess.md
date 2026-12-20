# Attempt numbers repeat and restart within one session

Issue: PROJ-1082. Base: `main`. Branch: `fix/proj-1082-attempt-numbers-repeat-and-res`. Pull request into: `main`.

## Issue

Sessions in the live view list attempts such as 1-12, 1, 2, 3, 1, and identical attempt lists on unrelated sessions.

## Summary
The `attempts` list on live view sessions repeats and restarts numbers and is shared between unrelated sessions, so it no longer says how many times this Execution was attempted.

## Steps to reproduce
Call `projects_read` with `resource: session, action: list` while a Run has several workers and launch retries.

## Expected behaviour
Attempts belong to one Execution, start at 1, increase by one per restart (Rex `rexAttempt`, process restart), and are never shared with another session.

## Actual behaviour (2026-12-20)
- Calling sessions for the Rex Run: `[1..12, 1, 2, 3, 1]`.
- Three different "Finish the Invoice CRM build-out" sessions (`agex_01a2940e29e0…`, `…0c3606…`, `…096229…`) each show `[7, 8, 9]`.
- "Agent sessions without an Issue" (`agex_01a293f1d600…`) shows 50 attempts.
- "Machine-scoped daemon orphan check" shows `[1, 1, 2, 3]`.

## Impact
Restart counts and the per-attempt history (Phase 5b, D21) cannot be trusted; the live view looks like workers crash-looped when they did not.

## Likely cause (to confirm)
Attempts are collected from the Run or Issue (or from all child Executions) instead of the Execution's own runtime bindings.

## Acceptance criteria
- [ ] Each session's attempts come only from its own Execution's runtime bindings.
- [ ] Numbers are unique and ordered within the session.
- [ ] A test covers two Executions on one Run with restarts on each.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1082`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/04-attempt-numbers-repeat-and-restart-within-one-sess.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
