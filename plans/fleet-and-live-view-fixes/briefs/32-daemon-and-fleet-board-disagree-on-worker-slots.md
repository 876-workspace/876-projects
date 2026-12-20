# Daemon and fleet board disagree on worker slots

Issue: PROJ-1115. Base: `main`. Branch: `fix/proj-1115-daemon-and-fleet-board-disagre`. Pull request into: `main`.

## Issue

On hz-main the daemon reports "workers 0 of 3" while the fleet board shows "2 slots free" for the same machine at the same time.

## Actual behaviour (2026-12-20 ~17:10 UTC)
- `eight76 daemon status`: `workers 0 of 3, 3956 MB available`.
- `eight76 fleet board`: `hz-main (online): 3618 MB free, 2 slots free, 0 running`.

## Expected behaviour
One slot limit per machine, read from one place, shown the same by the daemon, the board and admission.

## Acceptance criteria
- [ ] Board, daemon status and admission use the same limit and count.
- [ ] Memory figures name their source and time.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1115`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/32-daemon-and-fleet-board-disagree-on-worker-slots.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
