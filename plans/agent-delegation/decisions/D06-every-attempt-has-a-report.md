# D06 — Every terminal attempt has a readable report

Status: accepted (2026-11-08).

## Decision

When a worker ends without a final Execution Report, a synthetic one is written, in this order of preference:

1. the daemon, 30 s after exit (diff vs baseline, scope classification, classified cause, last activity);
2. the child's SessionEnd hook when no daemon runs (diff stat in cwd, cause unknown);
3. the API reconciliation when the process is `lost` (no diff available).

Format: `kind = "recovery"`, `status = "partial"` (or `"failed"` with no changes), title prefixed "Recovery report (synthetic)", idempotent `sourceRef = "daemon:recovery:<executionId>"` (hook: `hook:recovery:…`, server: `server:recovery:…`). Sections: Exit, Changes, Scope, Last activity, Checks ("No checks were observed"), Next action. It never claims a check passed.

Baseline: `HEAD` + `git status --porcelain=v1 -z` + content hashes of already-dirty files at launch/registration, so pre-existing user changes are excluded. Out-of-scope paths (outside `scopePaths` or matching `forbiddenPaths`) are listed and raise `scope.violation`; nothing is reverted automatically.

`execution_report_get` returns the full body in its text output (it printed only a header: `mcp/src/format.ts:932`).

## Why

Orchestrators lost work because exits left nothing but a dirty tree; reconstructing it cost more model time than the work itself.
