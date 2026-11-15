# PROJ-188 plan_import internal-error report

## Root cause
`importPlanningFolder` (`apps/api/src/modules/delivery/delivery.plan-import.ts`) treated
`tenants.resolveTenant(organizationId)` as a `{ tenant, error }` result. The real function
(`tenants.service.ts`) returns a `TenantRow | null`. So `tenantResolution.error` was `undefined`,
`undefined !== null` was always true, and every call returned `{ data: null, error: undefined }`,
which the HTTP layer reports as `projects/internal-error`, before the folder was even parsed.
The unit tests hid it because their `resolveTenant` mock returned the wrong `{ tenant, error: null }` shape.

## Diff summary
- `delivery.plan-import.ts`: use the tenant row directly; return `projects/tenant-not-found` when null.
- `delivery.plan-import.test.ts`: mock `resolveTenant` with the real shape (`{ id }`); add a test for the null tenant case.
- `delivery.plan-import-reviews.test.ts`: same mock-shape fix; add the missing `checkPlanningCompleteness`
  to its `plans.service` mock (the suite failed on that missing export).

## Observed test results
Run from `apps/api`:
- Before the fix (source reverted, tests updated, Prisma client generated with
  `PROJECTS_DATABASE_URL=... pnpm db:generate`): `pnpm vitest run src/modules/delivery/delivery.plan-import`
  failed, including the new tenant-not-found test and every import test (the real tenant shape broke the code).
- After the fix: same command, 2 files passed, 32 tests passed.
- Web/API/SDK type-checks: not run (host OOM).
