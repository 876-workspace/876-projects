# New Claude installs need manual account setup before delegate accepts them

Issue: PROJ-1106. Base: `main`. Branch: `fix/proj-1106-new-claude-installs-need-manua`. Pull request into: `main`.

## Issue

A Claude config directory with an eight76 profile (claude4) was refused by delegate until it was added as an account, mapped as an install and given rootSandbox by hand-editing accounts.json.

## Steps to reproduce
1. /root/.claude-account4 exists and logged in; profiles.json has claude4-sonnet-low and claude4-sonnet-medium.
2. eight76 delegate --profile claude4-sonnet-medium …

## Actual behaviour (2026-12-20, powerhouse)
1. `Error [projects/no-install]: No install for account "claude4"` although `eight76 accounts detect` lists it (high confidence).
2. After `accounts add` and `accounts map`: `Error [projects/access-unsupported]: Route … launches Claude trusted … as root … Set "rootSandbox": true on the install in ~/.876/accounts`. accounts map has no flag for it; I edited accounts.json by hand.
3. The new install got no 876 MCP server (PROJ-1087).

## Expected behaviour
A detected, logged-in install that a profile references is usable with one command (or automatically), with the same rootSandbox and MCP setup as its siblings.

## Acceptance criteria
- [ ] `eight76 accounts detect --apply` (or delegate on first use) adds and maps detected installs.
- [ ] `accounts map` accepts --root-sandbox, and defaults it on for Claude installs on root machines where siblings have it.
- [ ] The MCP server is ensured for the install.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1106`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/14-new-claude-installs-need-manual-account-setup-befo.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
