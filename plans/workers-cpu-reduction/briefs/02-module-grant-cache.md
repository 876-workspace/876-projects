# Projects module grant cache lifetime

Issue: PROJ-1079. Report: `plans/workers-cpu-reduction/reports/02-module-grant-cache.md` (write it in `/root/wt/workers-cpu-projects`). Work in `/root/wt/workers-cpu-876` (876 repo, branch `fix/projects-module-grant-cache`) on powerhouse. Do not commit.

## Current code

`packages/projects-provider-876/src/providers/core/projects-app-cache.ts`:

- `PROJECTS_ENTITLEMENT_TTL_MS = 10 * 60_000` is used for the org's app id (`rememberProjectsAppId`).
- `rememberProjectsModules` (line ~49) stores grants with a literal `60_000`.

`packages/projects-provider-876/src/providers/entitlements/876.ts` `resolveHostedModules` reads `projectsModuleGrants`; its doc comment says "a plan change reaches Projects within 60 s". Each miss costs a Core `GET /modules/entitlements` at ~400 ms CPU (65 calls/h idle).

## Target

- `rememberProjectsModules` uses `PROJECTS_ENTITLEMENT_TTL_MS`.
- Doc comment: within 10 minutes.
- Failures (`null`) are still never cached.
- Update tests that assert the 60 s lifetime; add one asserting a grant is still served at 9 minutes and refetched after 10.

## Checks

`pnpm --filter @876/projects-provider-876 exec tsc --noEmit` and vitest for the touched test files. Report exact results.

## Rules

Read `AGENTS.md`. Touch only this package. Do not commit, push or deploy. No run logs or scratch files.
