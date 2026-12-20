# Same account listed twice in fleet status

Issue: PROJ-1105. Base: `main`. Branch: `fix/proj-1105-same-account-listed-twice-in-f`. Pull request into: `main`.

## Issue

eight76 fleet status lists claude4 twice and codex twice, one entry with a reading and one without, so the owner cannot tell whether a new account was added correctly.

## Actual behaviour (2026-12-20)
- `claude4 (anthropic) · plan unknown · no reading yet · machines: hz-main (online) · no active collector lease`
- `claude4 (anthropic) · Claude Pro · ready · machines: powerhouse (online) · collector lease: powerhouse`
- usage snapshot: `Claude (claude4) (2 installs not linked)`.
- `codex (openai) · ChatGPT Plus …` and `codex (codex) · plan unknown · reading stale · machines: none`.

## Expected behaviour
One row per provider account with its installs per machine listed under it; an install not linked to an account shows as such, once.

## Acceptance criteria
- [ ] Covered by PROJ-1046 and PROJ-1047; this Issue tracks the fleet status display specifically.
- [ ] Owner can confirm a newly added account appears once with its machines.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1105`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/22-same-account-listed-twice-in-fleet-status.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
