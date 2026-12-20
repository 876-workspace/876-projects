# Deleted machine still listed in the fleet

Issue: PROJ-1111. Base: `main`. Branch: `fix/proj-1111-deleted-machine-still-listed-i`. Pull request into: `main`.

## Issue

foxy-boxy was deleted on 2026-12-18 but still appears in eight76 fleet board, fleet status and account install lists.

## Actual behaviour (2026-12-20)
- `foxy-boxy (offline): 4 slots free, not accepting work, 0 running, 0 waiting` at the top of every fleet board.
- `fleet status`: `foxy-boxy tools: agy, claude 2.1.330, cline 3.0.77, codex 0.169.0, opencode 1.19.5`; accounts list `machines: foxy-boxy (offline), hz-main, powerhouse`.
- SessionStart hook context: `foxy-boxy offline, 0 running, 14.4/15.2 GB free`.

## Expected behaviour
A machine can be retired: it leaves the board, fleet status, admission and account install lists, while its history stays on past Executions.

## Acceptance criteria
- [ ] `eight76 fleet retire <machine>` (or a Projects action) marks a machine retired.
- [ ] Retired machines are hidden from all live fleet views and never offered for launches.
- [ ] foxy-boxy retired.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1111`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/29-deleted-machine-still-listed-in-the-fleet.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
