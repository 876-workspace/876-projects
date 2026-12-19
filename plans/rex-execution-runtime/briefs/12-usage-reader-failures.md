# Failing usage readers shown as unknown

Issue: PROJ-1004
Repository: 876-projects, branch `fix/usage-reader-failures` from `origin/main`. Do not commit.

## Objective

`eight76 usage` must never present a failing or stale reader as available, and every failure must carry its reason. On 2026-12-19, readers for claude, claude2, agy, agy2, agy3 and agy4 had failed for 15 minutes; Codex and agy Neon looked usable while they were out, and orchestrators picked them.

## Current code (origin/main)

- `cli/src/daemon/usage-snapshot.ts` `readerState()` (around :96-118): a `failed` read sets `health: 'failing'`, `lastError: { reason: 'reader-failed', at }` and backs off, but keeps the old ledger rows, which `quotaOf`/`accountQuota` (around :127-140) still read as `available` until they age to stale.
- The reader error text is dropped: `lastError` has only a reason code.
- Test `usage-snapshot.test.ts:151-158` covers the failing state.

## Target behaviour

| Reader state | Account quota shown | Detail shown |
| --- | --- | --- |
| Last read succeeded, fresh | From rows | Unchanged |
| Last read failed (any reason) | `unknown`, never `available`; `exhausted` may stay if a reset time is still ahead | Reason, error message (truncated to 200 chars, no secrets), time of last success, next retry |
| Rows stale | `unknown` | Age |

Then find why the readers failed: run each reader once on powerhouse (`eight76 usage --json` and the reader functions directly), record the actual error per account, and fix the cause in the reader if it is in our code. claude2 on powerhouse is "Not logged in": that must show as `auth-required`, not a reader failure.

## Tests

Vitest cases for each table row in `usage-snapshot.test.ts`; `tsc --noEmit` in the CLI package.

## Report

Write `plans/rex-execution-runtime/reports/12-usage-reader-failures.md`: per-account error found, cause, fix, test output.
