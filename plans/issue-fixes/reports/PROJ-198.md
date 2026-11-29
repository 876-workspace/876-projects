## Long-running heavy checks

### Summary

The branch already contains the PROJ-198 runtime fix in `75e2bf1d`. This attempt strengthened its lease-renewal regression and checked the installed CLI and daemon on `hz-main`.

### Cause

Before `75e2bf1d`, a single failed `heavy.status` poll could stop an admitted command with exit 75. The poll used the daemon client's two-second default timeout.

### Fix

The existing runtime fix allows ten seconds for each running-job status request and stops the command after three consecutive failures. A successful request resets the failure count. The operation lock renews every 30 seconds for its 90-second TTL and still stops exclusive work on a lost renewal.

The updated regression advances the clock by two minutes and injects two failures at the start and two more after the original TTL. It checks all four renewals for the same fencing token and TTL, checks that the command exits successfully, and checks that the same token is released.

### Changed files

- `cli/src/heavy.test.ts` exercises repeated transient status failures during operation lock renewal.
- `plans/issue-fixes/reports/PROJ-198.md` records the change and verification.

### Verification

| Check | Result |
| --- | --- |
| `eight76 heavy --class test -- sleep 300` | Observed exit 0 after admission on `hz-main`. Both regression jobs stayed queued behind the sleep while memory was constrained. |
| Scoped tests on the current branch | Observed exit 0 with 51 passing tests in 1 file. |
| First regression check with immediate-stop polling | Observed exit 1 from pnpm workspace resolution. Vitest did not run in this attempt. |
| Regression check with immediate-stop polling, using installed Vitest | Observed 1 expected failure and 50 skipped tests. The heavy command returned 75 instead of 0. |
| `git diff --check` | Observed pass. |
| `fleet-reap` | Observed exit 0. The host reported full swap. |
| `projects_workflow docs.check` | Observed pass with zero open requirements using the assigned project ID and Run. The earlier call with the project key was refused. |

Scoped tests on the current branch

```sh
eight76 heavy --class test --key proj-198:regression -- env -u PROJECTS_DAEMON_DIR -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID -u PROJECTS_RUN_ID -u PROJECTS_BRIEF_ID pnpm --filter @876/agent-runtime exec vitest run src/heavy.test.ts --maxWorkers=1
```

Regression check with the immediate-stop polling behavior restored in a temporary copy of `cli/`. The copy retained the current ten-second timeout so the test failure could distinguish the stop behavior from a timeout argument change.

```sh
git show --format= 75e2bf1d -- cli/src/heavy.ts | sed '/^@@.*commandHeavy/,$d' | patch --directory "$trial_dir" -p1 -R
eight76 heavy --class test --key proj-198:before -- env -u PROJECTS_DAEMON_DIR -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID -u PROJECTS_RUN_ID -u PROJECTS_BRIEF_ID pnpm --dir "$trial_dir/cli" exec vitest run src/heavy.test.ts -t 'renews the lease past its TTL' --maxWorkers=1
eight76 heavy --class test --key proj-198:before -- env -u PROJECTS_DAEMON_DIR -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID -u PROJECTS_RUN_ID -u PROJECTS_BRIEF_ID node "$PWD/cli/node_modules/vitest/vitest.mjs" run --root "$trial_dir/cli" --config "$trial_dir/cli/vitest.config.ts" src/heavy.test.ts -t 'renews the lease past its TTL' --maxWorkers=1
```

### Known limitations

The five-minute check uses the installed command and shared daemon on `hz-main`. Both builds contain `75e2bf1d`. A full test suite and typecheck are outside the Brief's verification scope. The delegated 876 credential restricts project, Run, and session reads. The assignment attached to the standing INV-235 Run, and 876 used bundled guidance.
