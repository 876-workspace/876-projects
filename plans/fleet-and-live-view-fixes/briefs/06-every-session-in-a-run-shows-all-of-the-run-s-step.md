# Every session in a Run shows all of the Run's steps as planned

Issue: PROJ-1084. Base: `main`. Branch: `fix/proj-1084-every-session-in-a-run-shows-a`. Pull request into: `main`.

## Issue

Sessions list every phase of the Run, all as planned, even phases whose PRs are open or merged.

## Summary
Every session attached to a Run lists all of the Run's steps, and every step shows `planned`, even phases whose PRs are open or merged.

## Steps to reproduce
List sessions with `projects_read session list` for a Run with several delivered phases.

## Expected behaviour
- A worker session shows only its own Brief's step.
- An orchestrator shows the Run's steps with their real status (in progress, in review, done).

## Actual behaviour (2026-12-20, Run imprun_01a293a7875073a986a4990876c39b91)
- Calling sessions show phase-1 to phase-13 all `planned`.
- Phase 1 has PR #482, phase 4 has PR #490, phase 5 has PR #491 and phase 6 has PR #492 open; all still `planned`.
- Each worker session also lists only `planned`.

## Impact
The list response is large and wrong at the same time; the live view cannot show progress through a plan.

## Acceptance criteria
- [ ] Worker sessions carry their own Brief's step only.
- [ ] Step status follows Execution Reports and PR state.
- [ ] The live view list omits steps entirely (they belong to the Run page; see PROJ-1086).

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1084`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/06-every-session-in-a-run-shows-all-of-the-run-s-step.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
