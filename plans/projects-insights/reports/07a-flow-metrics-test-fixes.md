# Flow metrics test fixes

## Outcome

Complete. `flow-metrics.repository.test.ts` passes 13 of 13 tests. Both faults were in the test; `flow-metrics.repository.ts` did not need a change.

## Work performed

I read the Brief, the repository and its test, ran the test file (10 failed, 3 passed, matching the Brief), fixed the two causes and ran it again. I found no earlier 07a report.

## What was wrong

| Failing tests | Cause | Fix |
| --- | --- | --- |
| history (2), cycle and lead time (3), reopened and reopen rate (2), scope changes "sums both halves" (1), time in status (1): `Cannot read properties of undefined (reading 'sql')` | `beforeEach(() => queryRaw.mockReset())` returned the mock, because `mockReset` returns it. Vitest runs a function returned by a hook as teardown, so it called the mock with no argument after each test. These nine are the tests that give the mock an implementation. The repository's query calls were not the problem. | Gave the hook a block body so it returns nothing, with a comment saying why. |
| scope changes "counts Issues created in and moved into a Project": expected `e.type = $` | The assertion read `Prisma.Sql.sql`, which uses `?` placeholders (`$1` appears only in `.text`). The SQL does filter on event type, and the next assertion checks the `project-changed` value, as Brief 07 requires. | Changed the expected text to `e.type = ?`. |

## Changes

- `apps/api/src/modules/statistics/flow-metrics.repository.test.ts`: the hook body and one assertion.
- `plans/projects-insights/reports/07a-flow-metrics-test-fixes.md`: this report.

## How it works now

The `fixture` helper in the test answers each mocked `$queryRaw` call by a marker in its SQL. `beforeEach` resets the mock before each test and leaves nothing to run afterwards. Production behaviour is unchanged.

## Verification

| Command (from `apps/api`) | Result | Status |
| --- | --- | --- |
| `../../node_modules/.bin/vitest run src/modules/statistics/flow-metrics.repository.test.ts --maxWorkers=1`, before the fix | 10 failed, 3 passed | observed |
| The same command after the fix | 13 passed | observed |
| `../../node_modules/.bin/prettier --check src/modules/statistics/flow-metrics.repository.test.ts` | Passed | observed |
| Typecheck, lint and other test files | The Brief leaves heavy checks to the orchestrator | not run |

## Documentation

No documentation impact: only a test file and this report changed. The `docs.check` workflow could not run: without a project it asked for one, and with `PROJ` it answered that the project is outside the authorized scope.

## Not done

Nothing in this Brief. The tests mock the database, so the flow metric SQL has still not run against a real one, as the phase 7 report says.
