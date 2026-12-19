# Late exit facts accepted after the server ends an execution

Issue: PROJ-999

## What changed

- The authenticated runtime update accepts an exit code and `exitedAt` (Unix seconds) after a lost, startup-failed, or interrupted verdict. The run transaction updates the process binding and corrects the execution’s terminal status and finish time when the server verdict is the only outcome. It records the original verdict and both times in delivery activity, and adds the real exit to any existing daemon recovery report without changing the report’s result.
- A repeated exit with the same code is a successful no-op; a conflicting code or a non-exit update that tries to revive a terminal process still returns 409. A cancelled execution keeps its status, reason, and cancellation time; the exit code is stored and the actual process exit time is in its activity.
- The update is runtime evidence only. It does not accept the work, pass verification, complete a task or Run, replace a worker’s substantive report, or replay end checkpoints. The offline CLI sends the exit time from its exit record or file and retains a rejected execution for retry instead of treating a 409 as a successful sync.

## Verification

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects-api test src/modules/delivery/__tests__/delivery.runtime-repository.test.ts src/modules/delivery/__tests__/delivery.runtime-service.test.ts` | Passed: 49 tests. |
| `pnpm --filter @876/agent-runtime test src/daemon/offline-launch.test.ts` | 17 passed; two existing daemon-start tests could not bind a local Unix socket (`EPERM`). |
| `pnpm --filter @876/agent-runtime test src/daemon/offline-launch.test.ts -t 'syncs a dead offline worker\|surfaces a terminal rejection\|records the signal'` | Passed: six targeted CLI tests. |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime typecheck` | Passed. |
| `pnpm --filter @876/projects-api exec tsc --noEmit` | Not completed: the default and 6 GiB attempts were killed by the environment; a 4 GiB retry exhausted the Node heap. No compiler diagnostics were produced. |

## Known limitations

- A late correction requires a known numeric exit code and an observed time. A legacy offline record with no recoverable time, or a signal-only exit with no numeric code, is not guessed.
- No live Rex session, database writes, or full suites were run.
