# Process tracking follow-up

## Changes

Updated the three worker-limit tests to expect admission with a capacity warning. Corrected the observer-refusal test to expect the existing `no-work` classification when the process exits without evidence of work. Added a sweep test that checks an unchanged state produces no API updates or session/report reads.

## Verification

- `env -u PROJECTS_DEFAULT_USER_ID -u PROJECTS_RUN_ID -u PROJECTS_DAEMON_DIR -u PROJECTS_BRIEF_ID -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID -u XDG_RUNTIME_DIR -u PROJECTS_ORGANIZATION_ID -u PROJECTS_API_URL -u PROJECTS_ISSUE_ID pnpm --filter @876/agent-runtime exec vitest run src/daemon/engine.test.ts src/daemon/offline-launch.test.ts src/daemon/exit-reasons.test.ts --maxWorkers=1`: engine and exit-reasons passed; offline-launch had three failures. Two delegate cases now fail earlier because they have no calling session; the third expects an older error format.
- `env -u PROJECTS_RUN_ID -u PROJECTS_DAEMON_DIR -u PROJECTS_BRIEF_ID -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID -u XDG_RUNTIME_DIR -u PROJECTS_ORGANIZATION_ID -u PROJECTS_API_URL -u PROJECTS_ISSUE_ID pnpm --filter @876/agent-runtime exec vitest run src/daemon/engine.test.ts -t 'does not send API updates when a sweep finds no changes' --maxWorkers=1`: passed after adding API read assertions.
- `git diff --check -- cli/src/daemon/engine.test.ts`: passed.
- Typechecks were not run as directed by the Brief.

## Remaining work

Offline workers are still spawned by the CLI. The daemon cannot read the exit status of an already-spawned non-child process, so a correct handoff needs daemon-owned spawning or another durable exit-status channel, including recovery and sync race handling. The daemon entry point also received concurrent changes in this shared worktree; those changes were left untouched. Implement and test that handoff and resolve the three offline-suite failures.

The 876 context returned the assignment and session, but project and run details were denied by the delegated credential. The docs check succeeded after supplying the project ID and found no documentation requirements.
