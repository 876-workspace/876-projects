# Remove private 876 names from public Projects code

## Objective

No public source file outside the allowlist in D05 names the private package, a hosted-only variable, or compares a provider selection with `'876'`. The web uses `PROJECTS_SERVICE_KEY`. The retired edition map is gone.

Tracking: Issue PROJ-825; plan "Provider registry without hosted-specific code", Phase 3; branch `feat/provider-registry/phase-3` → pull request into `feat/provider-registry`.

## Read first

Decisions D05 and D06; Phase 1 report. Code:

- `src/lib/configuration.ts` (all), its tests (`grep -rl "configuration" src/lib --include=*.test.ts`)
- `apps/api/src/modules/delivery-library/delivery-library.routes.ts:165-195`
- `sdk/src/product/editions.ts`, `editions.test.ts`, and their export in `sdk/src/index.ts`
- `.env.example` (root) and `apps/api/.env.example`
- Find every remaining hit: `grep -rnE "projects-provider-876|API_876_SECRET_KEY|BILLING_API_URL|WORK_API_URL|STORAGE_API_URL|TIME_API_URL|OAUTH_ISSUER|=== '876'|!== '876'" src apps sdk scripts --include=*.ts --include=*.tsx --include=*.mjs | grep -v -E "\.test\.|__tests__|/dist/"`

## Requirements

| File | Change |
| --- | --- |
| `src/lib/configuration.ts` | `isLocalIdentity()` returns `(IDENTITY_PROVIDER ?? PROJECTS_PROVIDERS ?? 'local') === 'local'` with no throw; `projectsServiceKey()` returns `process.env.PROJECTS_SERVICE_KEY` |
| `delivery-library.routes.ts:178` | replace `providerSelections().identity === '876'` with `typeof providers.identity.serviceCredential === 'function'` when `LOCAL_SERVICE_KEY` is absent, keeping the local branch first: local key present → local credential; else identity service credential if the provider has one; else `null` |
| `sdk/src/product/editions.ts`, `editions.test.ts` | delete, and remove the export; delete any doc comment pointing at the edition map |
| `scripts/release/stage.mjs` comment naming the private tarball | reword to "a provider package tarball" |
| `scripts/verify-self-hosted.mjs:53` | remove the `API_876_SECRET_KEY` line; set `PROJECTS_SERVICE_KEY` to the same value as `LOCAL_SERVICE_KEY` |
| root `.env.example` | add `PROJECTS_SERVICE_KEY` beside `LOCAL_SERVICE_KEY` with a comment that they hold the same value in standalone installs |
| anything else the grep finds outside the D05 allowlist | rewrite to provider-neutral code, or report it if a rewrite would change behaviour |

## Constraints

- `mcp/` and `cli/` are allowlisted; do not change them.
- No behaviour change for standalone installs.

## Out of scope

- The CI check (Phase 4).

## Verification

Update the tests for each changed file; run only those. Run the grep above and include its output (expected: only allowlisted paths). Run `pnpm exec tsc --noEmit -p tsconfig.json` (web) and `pnpm --filter @876/projects typecheck`.

## Deliverables

- Pull request into `feat/provider-registry` titled `refactor: Remove hosted provider names from public code`.
- Report at `plans/provider-registry/reports/03-private-names-out-of-public-code.md`.
