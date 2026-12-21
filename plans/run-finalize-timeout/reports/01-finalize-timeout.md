# Finalize without a request timeout

## Summary

Completed. `run.finalize` now waits 300 s instead of 15 s, a lost answer tells the operator to rerun, and two per-item database loops on the server are batched. Not run against a deployed API, so the fix is not confirmed on a real large Run.

## Root cause

- The workflow used the ordinary 15 s deadline, and a POST is not retried. Finalize re-imports the plan folder (plan import alone is allowed 60 s plus 5 s per file) and records commits one at a time.
- Each commit cost about 7 sequential database round trips (counted from code, not timed). The CLI sends up to 200; PR 2009 has 74 commits and 100 files. How many that CLI call sent depends on the checkout it ran from.
- The docs check called `listForTarget` once per changed path, re-reading the same code-path references each time.
- Other work is small: one GitHub reconcile and one file list; per delivered Issue one lookup and one transaction.
- That the server did not finish because the Worker cancelled the request when the client left is an inference, not observed.
- `PROJECTS_HTTP_TIMEOUT_MS` and `EIGHT76_HTTP_TIMEOUT_MS` do not exist. The real variable is `PROJECTS_API_TIMEOUT_MS`, which was capped at 45 s.

## Changed files

- `sdk/src/request-timeout.ts`: finalize deadline, `projectsApiLongTimeoutMs`, 45 s cap removed from `projectsFetch`.
- `sdk/src/http.ts`: the override can raise the 45 s retry budget.
- `sdk/src/resources/workflows.ts`, `delivery.ts`: long deadline on both finalize routes; plan import honours a longer override.
- `cli/src/run-finalize.ts`: rerun advice and help text.
- `cli/README.md`: request deadlines.
- `apps/api/src/modules/delivery/delivery.attribution.ts`: `recordCommits`.
- `apps/api/src/modules/delivery/delivery.run-finalize.ts`: uses it.
- `apps/api/src/modules/delivery/delivery.decision-references.ts`: `listPathsWithCodeReferences`.
- `apps/api/src/modules/docs/docs.units.ts`: looks up Decisions only for referenced paths.
- `apps/api/src/modules/software/{software.repository,software.service,index}.ts`: `listRepositoryChangesBySourceRefs`.
- `.changeset/run-finalize-timeout.md`.
- Tests: `sdk/src/http.test.ts`, `cli/src/run-finalize.test.ts`, `delivery.attribution.test.ts`, `__tests__/delivery.run-finalize.test.ts`, `docs/__tests__/docs.units.test.ts`.

## How it works now

1. `eight76 run finalize` posts to `run.finalize` and waits up to 300 s. This is the long per-request deadline pattern plan import already uses; the SDK has no server job to poll (`delegate.wait` is a local daemon call).
2. The server reads tenant, Run, repositories and stored commits once, then writes only the commits that are missing. A repeat skips stored commits.
3. On `network/timeout`, `network/offline` or `projects/api-unavailable`, the CLI prints the error, the exact rerun command, and not to close records by hand.
4. `PROJECTS_API_TIMEOUT_MS` sets the ordinary deadline, and can only raise long ones.

## Deviations and known limitations

- Node's `fetch` stops waiting for headers at 300 s, so the variable cannot lengthen finalize on Node.
- Plan import inside finalize was not optimised. A new commit still takes its own transaction.
- Both finalize routes got the long deadline, not only the workflow.
- From reading the code: if a run is cut off after the server ends sessions, the rerun lists no open children, so the CLI will not stop their local processes. Not changed.
- Server step details for an Issue or Goal that fails to close still say "close by hand". Not changed.

## Verification

| Check | Result | Observation |
| --- | --- | --- |
| API vitest, 4 files (attribution, run-finalize, docs units, workflow) | pass | 66/66 |
| SDK vitest, all | 2 failures | 2936/2938; `knowledge-files.test.ts` and `product.test.ts` (Customers module) fail in files this change does not touch; not rerun on a clean checkout |
| CLI `run-finalize.test.ts` | pass | 43/43 |
| `tsc --noEmit` in `cli` | pass, then could not rerun | exit 0 with all code changes; only a help-text string changed afterwards, and the rerun was killed for memory. It compiles the changed SDK sources it imports |
| `tsc --noEmit` in `sdk` | could not run here | killed for memory, both full and changed-files-only; `http.test.ts` is not typechecked |
| `tsc` in `apps/api` | not run | excluded by the Brief |
| Prettier | partial | several files were already unformatted and were left so; new lines match Prettier |
| `docs.check` | could not run | refused: project outside the authorized scope |
| Finalize against a deployed API | not run | |

## Follow-up actions

- Typecheck `sdk` and `apps/api` on a machine with more memory.
- Run `docs.check` for the changed paths.
- Deploy the API and update the CLI, then rerun finalize for the stuck Run.
- `apps/api/src/db/generated/prisma` was generated locally to run tests (git-ignored).
