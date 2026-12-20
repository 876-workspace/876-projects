# Codex sign-in shared across machines gets revoked

Issue: PROJ-1119. Base: `main`. Branch: `fix/proj-1119-codex-sign-in-shared-across-ma`. Pull request into: `main`.

## Issue

Codex on hz-main lost its sign-in (refresh token revoked) while the same ChatGPT account stayed signed in on powerhouse; sharing one login across machines likely rotates and revokes the other's token.

## Actual behaviour (2026-12-20)
hz-main: `Your access token could not be refreshed because your refresh token was revoked. Please log out and sign in again.` powerhouse: `codex exec` worked. The owner had to sign in again with a device code.

## Expected behaviour
Each machine has its own Codex sign-in (device login per machine), never a copied auth file, and eight76 detects a copied or shared token.

## Acceptance criteria
- [ ] Setup guidance and `eight76 doctor` check that each machine's Codex auth is its own.
- [ ] A revoked token produces one clear fleet warning naming the machine (with PROJ-1096 keeping other machines usable).

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1119`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/35-codex-sign-in-shared-across-machines-gets-revoked.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
