# Fleet board worker count after quota stops

## Root cause
The board (`executionBoard` in `apps/api/src/modules/execution-requests/execution-request.service.ts`) counted a worker as running from two sources, and both let a worker that had already ended stay counted:

1. Dispatch requests in a holding state. A request counted as running when the machine's observed-process list named its execution, even if the daemon had already reported the end. A request whose finish never landed stayed `running` while its lease was valid.
2. Child executions. A child with an ended runtime binding (`exited`, `startup_failed`, `lost`, `cancelled`) was skipped only when it was not observed, so a stale observed-process list kept it counted.

A worker that ended on a usage limit at launch is reported as `startup_failed` or `exited`, so both paths counted it.

## Change
- Ended runtime bindings now win over the observed-process list. A `running` or `recovering` request whose execution has an ended binding is dropped from the board's request list and from the orchestrator's running count.
- A child execution with an ended binding is never counted, whether or not it is observed.
- Files: `apps/api/src/modules/execution-requests/execution-request.service.ts` and `apps/api/src/modules/execution-requests/execution-request.service.test.ts`.

## Tests
- New test: "does not count workers that ended on quota during launch as running (PROJ-299)". It uses two workers with ended bindings, a stale observed-process list and valid leases. It expects `runningWorkers` 0 and no listed requests. It fails without the fix and passes with it.
- `npx vitest run src/modules/execution-requests/` in `apps/api`: 2 files passed, 19 tests passed, 16 skipped. The skipped tests are the integration suite, which needs a database.
- The Prisma client was generated first with `pnpm generate`.
- tsc was not run, because hz-main is short of memory and the coordinator asked to skip it.
- Nothing is committed.
