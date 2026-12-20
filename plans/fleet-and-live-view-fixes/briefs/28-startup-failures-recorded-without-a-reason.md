# Startup failures recorded without a reason

Issue: PROJ-1113. Base: `main`. Branch: `fix/proj-1113-startup-failures-recorded-with`. Pull request into: `main`.

## Issue

Launches that never start end as startup_failed with reason=none and no report, so the orchestrator cannot tell a refused command, a dead daemon or a bad route apart.

## Actual behaviour (2026-12-20)
- agex_01a293a8ef5d…, agex_01a293acaa35…: `eight76 wait` → `startup_failed reason=none report=none`. The cause (powerhouse daemon not accepting commands; see PROJ-1073) appeared only in that machine's daemon.log.
- The execution timeline for agex_01a293a8ef5d… holds only "Run started".

## Expected behaviour
Every startup failure records a reason code and a one-line detail (command not accepted within the confirm timeout, daemon heartbeat rejected, route refused, preflight failed), shown by wait, the board and the timeline.

## Acceptance criteria
- [ ] No Execution ends startup_failed without a reason.
- [ ] The command-delivery timeout names the machine and how long it waited.
- [ ] The timeline shows the failure.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1113`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/28-startup-failures-recorded-without-a-reason.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
