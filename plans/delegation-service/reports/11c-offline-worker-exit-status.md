# Offline worker exit status

## Outcome

Offline worker exit status is recorded and replayed.

## Work performed

Added exit-file coverage and updated the launch tests.

## Changes

Added the wrapper exit file, sync reader and scan hook.

## How it works now

Offline worker wrappers atomically write exit status files on Linux. Sync reads and persists those statuses, maps signal exits, and retains lost status when no valid file exists. Waited launches use the same signal mapping. The daemon scans offline executions on its normal scan cadence. Updated launch tests and added exit-file coverage.

## Verification

- `env -u PROJECTS_DEFAULT_USER_ID -u PROJECTS_RUN_ID -u PROJECTS_DAEMON_DIR -u PROJECTS_BRIEF_ID -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID -u XDG_RUNTIME_DIR -u PROJECTS_ORGANIZATION_ID -u PROJECTS_API_URL -u PROJECTS_ISSUE_ID pnpm --filter @876/agent-runtime exec vitest run src/daemon/processes.test.ts src/daemon/offline-executions src/daemon/offline-launch.test.ts src/daemon/engine.test.ts src/daemon/exit-reasons.test.ts --maxWorkers=1`: observed pass, 98 tests across four files. The preceding run had one engine cancellation signal-count failure; it passed in the full rerun.
- `git diff --check -- cli/src/daemon/engine.ts cli/src/daemon/index.ts cli/src/daemon/processes.ts cli/src/daemon/processes.test.ts cli/src/daemon/offline-executions.ts cli/src/daemon/offline-launch.ts cli/src/daemon/offline-launch.test.ts plans/delegation-service/reports/11c-offline-worker-exit-status.md`: observed pass.
- Typechecks not run, as directed.

## Remaining work

The 876 docs check reported open module, package overview and feature documentation requirements, with the documentation gate off. The orchestrator should reconcile those package-level requirements. Project and Run details were denied to the delegated credential. No native todo tool was available in this harness.
