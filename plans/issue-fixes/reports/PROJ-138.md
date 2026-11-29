## Worker execution IDs in the CLI

### Summary

Verified that `eight76 children` shows distinct execution IDs for workers linked to a shared task. The branch already contained the formatter fix. This Brief adds command-level regression coverage.

### Cause

Before the formatter fix, linking a worker to a task replaced the execution ID at the start of its row. Workers on the same task therefore appeared to have the same ID.

### Work performed

Used the historical row rendering temporarily to reproduce the failure, then restored the current formatter and ran the scoped command tests.

### Changes

The regression test exercises the CLI command with two worker records from the Projects API.

### How it works now

Each text row starts with the worker's execution ID and ends with a separate task column. JSON includes `executionId` and `taskId` as separate fields.

### Changed files

- `cli/src/daemon/commands.test.ts` covers two workers linked to the same task in text and JSON output.
- `plans/issue-fixes/reports/PROJ-138.md` records the reproduction and verification.

### Verification

| Check | Observed result |
| --- | --- |
| `eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run src/daemon/commands.test.ts --maxWorkers=1 -t 'lists distinct execution IDs'` | Observed 1 failed and 23 skipped with the historical rendering. Both rows began with `itask_shared`. |
| `eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run src/daemon/commands.test.ts --maxWorkers=1` | Observed 24 passed with the current formatter. |
| `git diff --check` | Observed exit 0. |
| `fleet-reap` | Observed exit 0 with a high swap usage warning. |
| `projects_workflow docs.check` | Observed zero open requirements with the assigned project ID and Run. The first call required an explicit project ID. |
| Full workspace suite, typecheck, and live deployment checks | Not run. The Brief scopes verification to the affected behavior. |

### Known limitations

The assigned execution was on the standing INV-235 Run. The delegated credential restricted project and Run reads, and 876 used bundled guidance. The native todo tool was unavailable, so task progress was recorded through `projects_session update`.

### Not done

The test uses a fixture for the Projects API response. The historical parent execution and installed fleet runtime were outside the test.
