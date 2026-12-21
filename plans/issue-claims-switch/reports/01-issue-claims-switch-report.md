# Issue claim refusal switch added

## Summary
`ISSUE_CLAIMS_ENFORCEMENT=off` now stops Issue claim refusals. Claims are still recorded, heartbeated, listed and released. The Worker config sets the variable to `off`. Any other value, or unset, enforces as before.

## Changes
- `issue-claim.enforcement.ts` exports `claimEnforcement(value = process.env.ISSUE_CLAIMS_ENFORCEMENT)` (`'off'` only for exactly `off`, trimmed, case-insensitive) and `claimRefusalsEnabled()`. It is re-exported from the module `index.ts`.
- `claimIssue()` skips the `ISSUE_CLAIMED` and `SCOPE_CONFLICT` branches when refusals are off. The claim row, the status move (first live claim only), `joined` and the heartbeat are unchanged.
- `serverGates()` in `execution-request.service.ts` returns after the dependency check when refusals are off, so `ISSUE_CLAIMED` and `SCOPE_CONFLICT` are never returned and the claims query is skipped. Capacity, memory, fair share, dependency, lock and auth reasons are untouched.
- `apps/api/wrangler.jsonc` has `"vars": { "ISSUE_CLAIMS_ENFORCEMENT": "off" }` under the requested comment.
- Clients (CLI, MCP, SDK) are untouched; `join` still works.

## Changed files
- `apps/api/src/modules/issue-claims/issue-claim.enforcement.ts` (new)
- `apps/api/src/modules/issue-claims/issue-claim.enforcement.test.ts` (new)
- `apps/api/src/modules/issue-claims/issue-claim.service.ts`, `issue-claim.service.test.ts`, `index.ts`
- `apps/api/src/modules/execution-requests/execution-request.service.ts`, `execution-request.service.test.ts`
- `apps/api/wrangler.jsonc`

## Verification
On powerhouse, in a fresh worktree of `origin/main` (0968a0a29) with the changed files copied over and `pnpm install --frozen-lockfile`, `pnpm generate` in `apps/api`:
- `pnpm exec vitest run --config vitest.config.ts src/modules/issue-claims src/modules/execution-requests`: 7 files passed, 1 skipped (the integration file, needs a database); 98 tests passed, 16 skipped.
- `NODE_OPTIONS=--max-old-space-size=8192 pnpm typecheck` (`@876/projects-api`): 267 errors, the same 267 on clean `origin/main` (stashed changes). None are in files touched here. They look like missing built workspace packages, for example `@876/projects-provider-876`. Without the larger heap, tsc ran out of memory.
- The new tests cover: a second Run claiming with enforcement off (succeeds, two claims, one status move), the same with overlapping scopes, and on/unset (refused as before). Admission with enforcement off is reserved, with on or unset it is blocked with `ISSUE_CLAIMED`. `process.env` is restored after each test.
- The worktree `/root/wt/claims-check` on powerhouse was removed and pruned.

## How deploy vars reach production
`pnpm deploy:api` runs `scripts/workers/api.mjs deploy`, which runs `wrangler deploy` in `apps/api` and reads `apps/api/wrangler.jsonc`. There is no other source of Worker vars in `scripts/` or `.github/`: no `--var` flag, no `keep_vars` and no CI deploy step. `DELETION_MODE` and `DELIVERY_RECOVERY_MODE` appear only in `apps/api/.env.example`; they are not set in the Worker config, so they are unset in production unless set in the dashboard. A config `vars` entry is applied on every `wrangler deploy` and overrides a dashboard value of the same name, so the deploy path will not drop it. Removing the line from `wrangler.jsonc` and redeploying restores enforcement. I did not add `ISSUE_CLAIMS_ENFORCEMENT` to `.env.example` (outside the listed files).

## Known limitations
- The change is not deployed, and nothing was committed. Production keeps refusing until the next `pnpm deploy:api`.
- The defect-report path (`issue-claim.defect.ts`) relies on `ISSUE_CLAIMED` refusals so that concurrent reports of one defect produce one Issue. With enforcement off, later reports of an open defect claim as joiners instead of being refused, so they no longer leave the one evidence comment a refusal appends. Issue deduplication by fingerprint (advisory lock and unique index) is unchanged, so still one Issue per defect.
- Local development without `wrangler.jsonc` vars (Node API) enforces unless the variable is set.
