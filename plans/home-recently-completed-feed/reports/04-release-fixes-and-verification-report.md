## Summary

Updated the Home data tests for the current component props and verified the permission guard. Release verification remains incomplete: the web and API suites have failures, and both type checks ran out of resources.

## Changes

- Supplied `canViewCompleted` and `searchParams` to the existing tests. The old calls were out of date after the component contract changed.
- Added a test that Home passes a null completed feed to the dashboard when the viewer lacks permission. The shared dashboard request still runs for other Home data.
- Confirmed the Home page passes both props and found no `home-header` references under `src`.

## Verification

| Check | Result |
| --- | --- |
| `pnpm exec vitest run --config vitest.config.ts 'src/app/(app)/_components/home-data.test.tsx'` | Passed: 6 tests. |
| `pnpm test:web` | Interrupted after more than ten minutes; failures observed in Docs, board, access, credential, time and catalog tests. No final totals. |
| `pnpm exec vitest run --config vitest.config.ts 'src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx'` | Failed: 15 tests; the test's client mock lacks `knowledge.glossaryTerms`. |
| `pnpm --filter @876/projects-api exec vitest run src/modules/home-dashboard src/modules/issues` | Failed: 12 tests, 335 passed, 22 skipped. Failures include issue claim tests reaching an unavailable database, a validation expectation, authorization mock, and issue-write boundary violations. Home dashboard tests passed. |
| `pnpm exec tsc --noEmit -p tsconfig.json` (root) | Initial run killed; retry with `NODE_OPTIONS=--max-old-space-size=3072` exhausted heap. |
| `pnpm exec tsc --noEmit -p tsconfig.json` (`apps/api`) | Initial run killed; default-heap retry exhausted heap. A 4 GB retry was stopped when swap was nearly exhausted. |
| `git diff --check` | Passed before writing this report. |
| `rg -n 'home-header' src` | No matches. |

## Follow-up actions

Resolve the suite failures and rerun the full web suite and API suite. Run both type checks with sufficient memory. The 876 context returned the assignment and session, but project and Run detail were unavailable to the delegated credential.
