# Fleet board shows every claim with status unknown

Issue: PROJ-1114. Base: `main`. Branch: `fix/proj-1114-fleet-board-shows-every-claim`. Pull request into: `main`.

## Issue

Every claim row on eight76 fleet board ends in "unknown", including claims whose worker is running or has ended.

## Actual behaviour (2026-12-20)
`claim PROJ-1062 agex_01a293a6886c… unknown`, `claim PROJ-1065 agex_01a2941ec834… unknown` (worker running), `claim PROJ-992 agex_01a28f80d01d… unknown` (held for over 19 hours).

## Expected behaviour
A claim shows its holder's state (running, idle, ended) and age; claims of ended Executions are released or shown as stale.

## Acceptance criteria
- [ ] Claim rows show holder state and age.
- [ ] Claims held by ended Executions are released.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1114`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/31-fleet-board-shows-every-claim-with-status-unknown.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
