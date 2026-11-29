## Delegation dependencies, effort, and wait

### Summary

Local managed delegates stay queued until every `--after` predecessor finalizes. A requested effort takes precedence over conflicting profile arguments. `eight76 wait <executionId>` follows the local daemon while it is still tracking the worker.

### Cause

The daemon already checked dependencies for managed processes. The offline launcher warned about missing dependency checks and started anyway. A missing delegation snapshot yielded an empty predecessor list, and T3 launched outside process admission. The command builder appended profile arguments after its generated effort setting. The wait command could accept an API terminal result while the local process was still running.

### Fix

- Require a reachable daemon for `--after`, verify that Projects recorded every requested ID, and require a delegation snapshot before launch. Offline and T3 launch paths return explicit errors when they cannot queue the dependency list.
- Remove conflicting effort options from profile arguments when building the headless command. Preserve unrelated configuration and the requested effort in manual fallback commands.
- Consult local process state before accepting a server-side terminal result for a specific execution. The daemon terminal event retains priority.

### Changed files

- `cli/src/cli.ts`, `cli/src/daemon/delegations.ts`, and `cli/src/daemon/offline-launch.ts` handle dependency admission and refusal.
- `cli/src/harnesses/command.ts` and `cli/src/native-worker-command.ts` build commands with the selected effort.
- `cli/src/daemon/commands.ts` handles wait precedence.
- `cli/src/daemon/delegate-cli.test.ts`, `cli/src/daemon/delegations.test.ts`, `cli/src/daemon/offline-launch.test.ts`, and `cli/src/daemon/commands.test.ts` cover regressions.

### Verification

| Check | Result |
| --- | --- |
| Initial regression command | Observed 3 failures and 66 skips. The worker's environment interfered with the effort and offline fixtures. |
| Isolated regression command before the fix | Observed all 3 expected failures and 66 skips. The launched command carried both efforts, offline launch returned 0, and wait returned 0 while the worker was still running. |
| Isolated scoped command after the fix | Observed 192 passing tests across 5 files on the first run and 195 passing tests across 5 files on the final run. |
| `git diff --check` | Observed pass. |
| `fleet-reap` | Observed exit 0 after both scoped runs. The machine reported high swap usage. |
| `projects_workflow docs.check` | Observed refusal. The first call needed a project. The retry with `PROJ` and the assigned Run was outside the worker credential scope. |
| Live fleet reproduction and typecheck | Not run. Verification used isolated CLI and daemon fixtures with the brief's scoped test command. |

Initial regression command

```sh
eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegations.test.ts src/daemon/offline-launch.test.ts src/daemon/commands.test.ts -t 'requested effort over matching|offline delegate whose|locally running worker' --maxWorkers=1
```

Isolated regression command

```sh
eight76 heavy --class test -- env -u PROJECTS_DAEMON_DIR -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID -u PROJECTS_RUN_ID -u PROJECTS_BRIEF_ID -u CODEX_THREAD_ID -u CODEX_SESSION_ID pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegations.test.ts src/daemon/offline-launch.test.ts src/daemon/commands.test.ts -t 'requested effort over matching|offline delegate whose|locally running worker' --maxWorkers=1
```

Isolated scoped command

```sh
eight76 heavy --class test -- env -u PROJECTS_DAEMON_DIR -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID -u PROJECTS_RUN_ID -u PROJECTS_BRIEF_ID -u CODEX_THREAD_ID -u CODEX_SESSION_ID pnpm --filter @876/agent-runtime exec vitest run src/daemon/commands.test.ts src/daemon/delegate-cli.test.ts src/daemon/delegations.test.ts src/daemon/offline-launch.test.ts src/harnesses/command.test.ts --maxWorkers=1
```

### Known limitations

Dependency queuing is available for local managed processes. T3 profiles and offline launches report why `--after` cannot be honored. The report attaches to the worker's assigned INV-235 standing Run. The delegated credential restricted project and Run details, and 876 used bundled guidance.
