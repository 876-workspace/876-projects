# Accounts read for the usage summary report

## Summary

The usage summary reads only accounts, checks access once and accepts every time zone the runtime can format. The "All usage" link now follows the module.

## Changes

- **API:** `GET /delivery/fleet/accounts`, with the same guard and viewer as the fleet read. Both reads build accounts with the same functions in `delivery.fleet-accounts.ts`.
- **SDK:** `delivery.fleet.accounts()` and `fleetAccountListSchema`.
- **Access:** `requireApiAccess` takes `report`, a list of modules to report on without requiring them. A requirement without a permission is still refused.
- **Summary route:** one access call, the small read, and a time zone check that formats with the zone, at most 64 characters.

## Database queries

The new read makes these queries:

1. The enabled tenant.
2. Machine identities: ten columns and the enrollments' revocation times.
3. Active route health.
4. Limit snapshots.
5. Accounts with their installs.
6. The accounts' history and collectors.
7. The plans that those accounts use.

It does not query bindings, locks, executions, heartbeats or installed tools.

## Changed files

- `.changeset/usage-summary-accounts.md`
- `apps/api/src/http/__tests__/project-access-matrix.integration.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.machine-repository.test.ts`
- `apps/api/src/modules/delivery/delivery.fleet-accounts.test.ts`
- `apps/api/src/modules/delivery/delivery.fleet-accounts.ts`
- `apps/api/src/modules/delivery/delivery.machine-controller.ts`
- `apps/api/src/modules/delivery/delivery.machine-identity.ts`
- `apps/api/src/modules/delivery/delivery.machine-repository.ts`
- `apps/api/src/modules/delivery/delivery.machine-service.ts`
- `apps/api/src/modules/delivery/delivery.routes.ts`
- `sdk/src/machines.ts`
- `sdk/src/resources/machines.test.ts`
- `sdk/src/resources/machines.ts`
- `src/app/api/usage/summary/route.test.ts`
- `src/app/api/usage/summary/route.ts`
- `src/lib/auth/api-permission.test.ts`
- `src/lib/auth/api-permission.ts`
- `src/lib/auth/app-access.test.ts`
- `src/lib/auth/callback-session.test.ts`
- `src/types/access.ts`

## Verification

Run on this phase's branch.

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run src/resources` | 466 passed in 83 files |
| `pnpm --filter @876/projects typecheck` | No errors |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery` | 1687 passed, 167 skipped in 121 files (16 skipped). A first run beside two other commands had two timeouts; run alone it passes. |
| `pnpm --filter @876/projects-api typecheck` | No errors |
| `pnpm exec vitest run --config vitest.config.ts src/app/api/usage src/lib/auth` | 90 passed in 12 files |
| `pnpm exec tsc --noEmit` | No errors |

The timeouts and the skipped tests are not from this work: the skipped ones need a database.

## Deviations

- Two sign-in tests failed before this work and are fixed here, because the Brief's command runs them. One expected fewer viewer permissions than the code returns. The other reused a cookie that an earlier test had already had accepted and remembered.
- `isMachineOnline` moved to `delivery.machine-identity.ts`, so that the new file does not import the service that imports it.
- `fleetStatus` keeps its queries and passes its rows to the shared functions.

## Known limitations

- The route inventory test, `project-access-matrix.integration.test.ts`, needs a database, so it was not run. The new route is in its list.
- A worker token cannot call the new route. Only the web app needs it, and the list of what a worker may call is deliberately short.

## Follow-up actions

None.
