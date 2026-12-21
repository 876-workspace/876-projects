# Finalize without a request timeout

Phase 1 · Issue PROJ-1133 · Worktree `/root/wt/projects-finalize` (branch `fix/run-finalize-timeout`). Edit and report; do not commit.

## What happens

2026-12-21, twice: `eight76 run finalize --run imprun_01a298e7cb9473089c052cdbadd921aa --pr https://github.com/876-workspace/876/pull/2009` printed `Error [network/timeout]: Projects API did not answer within 15 s (POST /v1/organizations/…/workflows/run.finalize)`. Setting `PROJECTS_HTTP_TIMEOUT_MS` and `EIGHT76_HTTP_TIMEOUT_MS` changed nothing. Afterwards the Run's Issues were still `in-review`, so the server either did not finish or rolled back.

## Where to look

- CLI: `cli/src/run-finalize.ts` (and `run-finalize-merge.ts`) calls the workflow.
- The 15 s timeout message comes from `sdk/src/request-timeout.ts` (see the copy under `planwt/` only for reference; edit the real `sdk/`). Find how the SDK client picks a timeout per request and whether long workflows can opt out.
- API: the `run.finalize` workflow handler under `apps/api/src/modules/` (search `run.finalize`). Note the API runs on Cloudflare Workers: a request that runs past the client timeout may keep going or be cut off.

## Target

| Case | Result |
| --- | --- |
| Finalize on a Run with many Issues, worktrees and sessions | Completes and prints its receipt. No 15 s cut-off. |
| Server work takes longer than one request should | Either the workflow runs as a background job that the CLI polls until done (preferred if a job/poll pattern already exists in the SDK, e.g. for `delegate.wait` or plan import), or the CLI passes a long per-request timeout for this workflow only. Pick the existing pattern; say which in the report. |
| Client gives up or the network drops | A rerun is safe: finalize stays idempotent and resumes. The error tells the operator to rerun, not to close records by hand. |
| A user wants a different timeout | One documented env var actually applies to SDK requests, or remove the dead ones from any help text. |

Find out why the server did not finish: measure the handler's work (number of DB calls per Issue, GitHub calls) and remove obvious N+1 work if that is the real cause.

## Tests

Unit tests for the timeout selection and the poll or long-timeout path, and for the rerun message. Run the changed test files with vitest, and `pnpm exec tsc --noEmit` in `sdk` and `cli`. Skip the full `apps/api` typecheck (another worker is fixing its pre-existing errors); run only the changed API test files.

## Report

Write `plans/run-finalize-timeout/reports/01-finalize-timeout.md`: root cause, the fix, tests run with results.
