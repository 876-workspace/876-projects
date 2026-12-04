# Flow metrics test fixes

Corrective Brief for phase 7 (PROJ-316). Do not redo phase 7 and do not overwrite `reports/07-flow-metrics.md`.

## Objective

`apps/api/src/modules/statistics/flow-metrics.repository.test.ts` fails 10 of its tests. Make them pass. Where the code is wrong, fix `flow-metrics.repository.ts`. Where the test's mock or SQL-text expectation is wrong, fix the test. Keep every behaviour that Brief 07 describes.

## Failures seen on hostbox

There are two kinds:
- `TypeError: Cannot read properties of undefined (reading 'sql')`. The test's mocked query function doesn't match how the repository calls the database. It is either called a different number of times or with a different shape. Read both files and align the mock with the real call sequence.
- `expected 'SELECT count(*)::int AS n FROM ( SELE…' to contain 'e.type = $'`. The scope-changes SQL doesn't filter on event type the way the test expects. Check which is right against Brief 07 and fix that one.

Failing tests: history (2), cycle and lead time (3), reopened and reopen rate (2), scope changes (2), time in status (1).

## Rules

- Touch only `flow-metrics.repository.ts`, `flow-metrics.repository.test.ts` and, if needed, `issue-metric-runners.ts`. Other workers are editing other files in this worktree.
- Do not commit. Do not run the heavy queue on hz-main. Run only this one test file, from `apps/api`, with `../../node_modules/.bin/vitest run src/modules/statistics/flow-metrics.repository.test.ts`.
- Write your report to `plans/projects-insights/reports/07a-flow-metrics-test-fixes.md`. Say what was wrong for each failure, what you changed, and give the final test count.

## Raw output
```
 FAIL  src/modules/statistics/flow-metrics.repository.test.ts > history > is unavailable for a window that starts before the first event
 FAIL  src/modules/statistics/flow-metrics.repository.test.ts > history > is unavailable when the tenant has no events
 FAIL  src/modules/statistics/flow-metrics.repository.test.ts > cycle and lead time > reports the median and p85 from SQL percentiles
 FAIL  src/modules/statistics/flow-metrics.repository.test.ts > cycle and lead time > leaves empty buckets out of the series
 FAIL  src/modules/statistics/flow-metrics.repository.test.ts > cycle and lead time > has nothing to measure without finished Issues
 FAIL  src/modules/statistics/flow-metrics.repository.test.ts > reopened Issues and the reopen rate > divides reopened by completed Issues in basis points
 FAIL  src/modules/statistics/flow-metrics.repository.test.ts > reopened Issues and the reopen rate > is unavailable when nothing was completed
 FAIL  src/modules/statistics/flow-metrics.repository.test.ts > scope changes > sums both halves
 FAIL  src/modules/statistics/flow-metrics.repository.test.ts > time in status > averages seconds per workflow category over the finished Issues
TypeError: Cannot read properties of undefined (reading 'sql')
 ❯ text src/modules/statistics/flow-metrics.repository.test.ts:29:44
     27|   filters: {},
     28| }
     29| const text = (sql: { sql: string }) => sql.sql.replace(/\s+/g, ' ')
       |                                            ^
     30|
     31| /** Answers each query by a marker in its SQL, like a fixture of Issue…
 ❯ src/modules/statistics/flow-metrics.repository.test.ts:37:19
--
 FAIL  src/modules/statistics/flow-metrics.repository.test.ts > scope changes > counts Issues created in and moved into a Project
AssertionError: expected 'SELECT count(*)::int AS n FROM ( SELE…' to contain 'e.type = $'

Expected: "e.type = $"
Received: "SELECT count(*)::int AS n FROM ( SELECT i.created_at AS ts FROM projects_issues i WHERE i.tenant_id = ? AND i.deleted_at IS NULL AND i.archived_at IS NULL AND i.project_id = ? AND i.created_at >= ?::bigint AND i.created_at < ?::bigint UNION ALL SELECT e.created_at AS ts FROM projects_issue_events e JOIN projects_issues i ON i.id = e.issue_id AND i.tenant_id = e.tenant_id WHERE i.tenant_id = ? AND i.deleted_at IS NULL AND i.archived_at IS NULL AND e.tenant_id = ? AND e.type = ? AND e.to_value = ? AND e.created_at >= ?::bigint AND e.created_at < ?::bigint) t"

 ❯ src/modules/statistics/flow-metrics.repository.test.ts:140:29
    138|   it('counts Issues created in and moved into a Project', () => {
    139|     const sql = scopeChangeSql(project, 'added')
    140|     expect(text(sql.total)).toContain('e.type = $')
```
