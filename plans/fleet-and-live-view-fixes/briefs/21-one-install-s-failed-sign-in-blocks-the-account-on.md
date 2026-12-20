# One install's failed sign-in blocks the account on every machine

Issue: PROJ-1096. Base: `main`. Branch: `fix/proj-1096-one-install-s-failed-sign-in-b`. Pull request into: `main`.

## Issue

hz-main's Codex refresh token was revoked; its usage reader recorded a refusal on the shared codex account, and delegate refused Codex launches on powerhouse, where Codex was signed in and working.

## Steps to reproduce
1. Codex signed in on powerhouse and hz-main with the same ChatGPT account; hz-main's token revoked.
2. On powerhouse: eight76 delegate --profile codex-sol … or eight76 run --harness codex …

## Actual behaviour (2026-12-20)
`Error [projects/route-suspended]: Account codex·gpt-6.2-sol·medium is refused: Your access token could not be refreshed because your refresh token was revoked …` on powerhouse, while `codex exec` there answered normally. `eight76 usage snapshot --refresh` on powerhouse did not clear it (no new reading; the collector lease is on hz-main).

## Expected behaviour
Sign-in failures belong to the install and machine that hit them. Other installs of the same account keep launching; usage readings stay per account.

## Impact
One stale login on one machine stopped all Codex work on the fleet until the owner signed in again.

## Acceptance criteria
- [ ] Auth refusals are recorded per install (machine + config dir), not per account.
- [ ] A launch on a healthy install proceeds (with a warning naming the other install).
- [ ] The refused install's reading recovers on the next successful read.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1096`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/21-one-install-s-failed-sign-in-blocks-the-account-on.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
