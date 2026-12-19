# Database load test repairs

Corrective phase for PROJ-990 (database load per request). Do not redo Phase 5; fix only the regressions below in the shared checkout on powerhouse (`/root/projects/876-projects`). Another worker (PROJ-987) edits this checkout at the same time: touch only the files named here and the tests they break.

## Failures to fix

Running, from `apps/api`:

```
npx vitest run src/db src/modules/agent-sessions src/modules/delivery src/modules/execution-requests src/modules/guidance src/modules/module-state src/modules/ai-catalog
```

fails 20 tests, mainly `src/modules/delivery/delivery.locks.test.ts` (15) and `src/modules/guidance/guidance.service.test.ts` (3). The error is `Can't reach database server at 127.0.0.1:1` from `prisma.tenant.findUnique` in `tenants.repository.ts:10`, reached through `http/module-access.ts:18` → `module-state.service.ts effectiveModules` → `listModuleStates`. Tests return 500 instead of 409/403.

Cause: Phase 5 changed import paths (for example `module-state.service.ts` now imports `resolveTenant` from `../tenants/index.js`, and `http/module-access.ts` reaches `module-state.service.js` directly), so the tests' `vi.mock('../module-state/index.js', ...)` and similar mocks no longer intercept and real Prisma is called.

## What to do

1. Find each import path Phase 5 changed in `apps/api/src/http/module-access.ts`, `apps/api/src/modules/module-state/*`, `apps/api/src/modules/tenants/tenants.service.ts` and the guidance service, and restore the module boundary the tests mock (import through the module's `index.js` as before), keeping the request memoisation (`memoizeRequest`) Phase 5 added.
2. Do not weaken or delete tests. Change a test only if its mock target genuinely moved, and then mock the new path.
3. Re-run the command above until it passes, plus `npx vitest run src/modules/tenants` and `npx tsc --noEmit -p .` (report any errors in files you touched; ignore pre-existing errors elsewhere).

## Report

File a final report with the files changed and the exact test output counts.
