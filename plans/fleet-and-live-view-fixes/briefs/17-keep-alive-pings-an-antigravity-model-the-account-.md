# Keep-alive pings an Antigravity model the account does not offer

Issue: PROJ-1100. Base: `main`. Branch: `fix/proj-1100-keep-alive-pings-an-antigravit`. Pull request into: `main`.

## Issue

The daemon tries a keep-alive on agy2 and agy3 with gemini-4-hydrogen-low every 25 minutes and skips it each time because the model is not offered.

## Actual behaviour (powerhouse daemon.log, 2026-12-20)
`Keep-alive: agy2 pro gemini: ping model gemini-4-hydrogen-low not offered, skipped` and the same for agy3, repeated all day. agy2 is exhausted and agy3 signed out, so no window is kept alive.

## Expected behaviour
Keep-alive picks the cheapest model the account offers (from the AI catalog and the account's model list), and stops trying on signed-out accounts with one clear warning.

## Acceptance criteria
- [ ] Keep-alive model chosen from the offered models.
- [ ] Signed-out or exhausted accounts are skipped with a single log line per state change.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1100`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/17-keep-alive-pings-an-antigravity-model-the-account-.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
