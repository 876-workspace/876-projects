## Daemon worker limits and queue recovery

### Summary

The daemon reads the current worker limit before spawning a managed worker. Integration tests verify that changing or removing the override updates status and releases queued work, that lowering the limit during admission holds the launch until a slot frees, and that a queued Brief starts with its saved environment within the four-second post-restart check.

### Cause

The branch already had live config reload and queue recovery from #184. An admission pass could still use a stale limit after waiting for Projects or local I/O. The restart test used a 100 ms admission interval, so it could pass even if startup waited for the periodic check.

### Work performed

Reproduced the live limit race and exercised restart with the normal 15-second admission interval and a four-second deadline.

### Changes

Refresh the limit at the final worker-count check before spawn. Update the adjacent lost-process assertion to match the current recovery report title. Document the machine override, how to check and remove it, and interactive launch via `--attach`.

### How it works now

A launch waiting on a server check uses the current cap when it reaches the final worker count. A worker exit triggers a new admission pass, and the startup scan rechecks restored launches.

### Changed files

- `cli/src/daemon/engine.ts` refreshes the limit before spawn.
- `cli/src/daemon/daemon.integration.test.ts` covers live status, a lower limit during admission, and restart recovery.
- `cli/README.md` documents worker limit configuration and queue behavior.

### Verification

| Check | Observed result |
| --- | --- |
| Initial integration file run | Observed 15 passed and 1 failed on the stale lost-process report title. |
| Restart and live override command | Observed 3 passed and 13 skipped. The startup scan admitted restored work before the periodic check. |
| Red regression command | Observed 1 failed and 16 skipped. The second launch returned `running` after the limit dropped to one. |
| Focused regression command | Observed 5 passed and 12 skipped. |
| Integration file run after the spawn fix | Observed 16 passed and 1 failed on the same report title assertion. |
| Final integration file run after aligning the report title assertion | Observed 17 passed. |
| `pnpm exec eslint cli/src/daemon/engine.ts cli/src/daemon/daemon.integration.test.ts` | Observed exit 0. |
| `git diff --check` | Observed exit 0. |
| `fleet-reap` | Observed exit 0 and a high swap usage warning. |
| `projects_workflow docs.check` | Observed zero open requirements. |
| Full workspace suite, typecheck, and live daemon restart | Not run. Verification used the scoped daemon integration file and isolated fixtures. |

Integration file command

```sh
eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run src/daemon/daemon.integration.test.ts --maxWorkers=1
```

Restart and live override command

```sh
eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run src/daemon/daemon.integration.test.ts --maxWorkers=1 -t 'worker limit override|queued launch across a daemon restart'
```

Red regression command

```sh
eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run src/daemon/daemon.integration.test.ts --maxWorkers=1 -t 'lower worker limit'
```

Focused regression command

```sh
eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run src/daemon/daemon.integration.test.ts --maxWorkers=1 -t 'worker limit|queued launch across a daemon restart|queues a launch until its dependency'
```

### Known limitations

The report attaches to the assigned INV-235 standing Run. The delegated credential restricted project and Run details, and 876 used bundled guidance. The documentation check required the project ID from the delegated scope.

### Not done

The installed fleet daemon still needs the normal release process to pick up the code.
