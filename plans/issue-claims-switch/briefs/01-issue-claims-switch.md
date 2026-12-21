# Add a switch that turns off Issue claim refusals

Issue PROJ-1123 · Claude Sonnet high · Report: `plans/issue-claims-switch/reports/01-issue-claims-switch-report.md`

## Why
The owner wants Issue claim refusals off for a while (2026-12-21). Claims must keep being recorded, heartbeated, listed on the fleet board and released as today; only the refusals stop.

## Current code
- `apps/api/src/modules/issue-claims/issue-claim.service.ts`, `claimIssue()`: throws `ClaimRefusedError('ISSUE_CLAIMED', …)` when another Run holds the Issue and `request.join` is false (around line 178), and `SCOPE_CONFLICT` when a live claim on the same repository and branch has overlapping `scopePaths` (the block after it).
- `apps/api/src/modules/execution-requests/execution-request.service.ts` (around lines 815–870): the launch admission check returns `{ code: 'ISSUE_CLAIMED' }` for another Run's live claim and a scope-overlap code for overlapping scopes.
- Flags are read from `process.env` (Worker `vars` through `nodejs_compat`), for example `process.env.DELETION_MODE` and `resolveRecoveryMode(process.env.DELIVERY_RECOVERY_MODE)` in `delivery.recovery-service.ts`.

## Work
1. Add `apps/api/src/modules/issue-claims/issue-claim.enforcement.ts` exporting `claimEnforcement(value = process.env.ISSUE_CLAIMS_ENFORCEMENT): 'on' | 'off'` (`'off'` only for the exact value `off`, case-insensitive and trimmed; anything else, including unset, is `'on'`) and `claimRefusalsEnabled(): boolean`. Unit tests.
2. In `claimIssue()`, when refusals are disabled, skip both refusal branches and go on to create the claim as normal (the claim row, status move and heartbeat stay unchanged).
3. In the execution-request admission check, when refusals are disabled, do not return the `ISSUE_CLAIMED` or scope-overlap results. Leave every other admission reason (capacity, memory, fair share, dependencies, operation locks, account auth) unchanged.
4. Do not change clients (CLI, MCP, SDK); `join` keeps working.
5. Add `"vars": { "ISSUE_CLAIMS_ENFORCEMENT": "off" }` to `apps/api/wrangler.jsonc`, with a `//` comment above it: "Temporary (PROJ-1123, owner 2026-12-21): claims are recorded but never refused. Remove to restore enforcement." Check whether any other file supplies Worker vars for deploys (search `scripts/` and `apps/api` for how `DELETION_MODE` reaches production) and make sure the deploy path will not drop or override this var; report what you found.
6. Tests: in `issue-claim.service.test.ts` and the execution-request tests, cover a second Run claiming and launching on a claimed Issue with enforcement `off` (succeeds, both claims listed) and `on`/unset (refused as today). Restore `process.env` after each test.

## Touches
`apps/api/src/modules/issue-claims/**`, `apps/api/src/modules/execution-requests/execution-request.service.ts` and its tests, `apps/api/wrangler.jsonc`, the report file.

## Rules
Work only in the worktree `/root/wt/projects-claims-switch` (branch `feat/issue-claims-switch`). Never change `/root/projects/876-projects` or any other checkout. Do not commit, push, deploy, run `wrangler` or touch secrets. pnpm only, no new dependencies. hz-main is short of memory and disk: run no install or tests here. Run them on powerhouse: `ssh powerhouse`, `cd /root/projects/876-projects && git fetch origin && git worktree add /root/wt/claims-check origin/main`, copy your changed files across with `scp` or `rsync`, `pnpm install --frozen-lockfile`, run the scoped vitest files and `pnpm --filter <api package> typecheck`, then remove that worktree (`git worktree remove`, `git worktree prune`). Start a child 876 session (issue PROJ-1123, role agent, parent `agex_01a2968ac43e74d38eea853831376ce5`) and end it with outcome, summary and changed paths; if 876 is unavailable, carry on.

## Report
Title "Issue claim refusal switch added". Summary, changes, changed files, the exact verification commands and results (say if a check was not run and why), how deploy vars reach production, known limitations. Finish with a short message: outcome, files written, anything unresolved.
