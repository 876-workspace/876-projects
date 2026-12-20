# Machine heartbeat runtimes field rejected by the deployed Projects server: report

Issue: PROJ-1073. Branch: `fix/proj-1073-machine-heartbeat-runtimes-fie`. Pull request: https://github.com/876-workspace/876-projects/pull/514 (into `main`).

## Summary

`main`'s server schema already accepts `facts.runtimes`, so the server side ships with the next release. The client now survives the gap: a heartbeat refused for unrecognized fact keys is resent without only those keys, and the daemon logs the downgrade. A contract test checks the daemon's real facts against the shared heartbeat schema. Nothing was deployed.

## Changed files

- `cli/src/daemon/api.ts` (`withoutUnrecognizedKeys`, heartbeat resend, `onHeartbeatDowngrade` option)
- `cli/src/daemon/index.ts` (downgrade log line)
- `cli/src/daemon/api.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/api.test.ts` | 19 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/heartbeat.test.ts src/daemon/machine-monitor.test.ts src/daemon/machine.test.ts src/daemon/daemon.integration.test.ts` | 41 passed, 1 failed (same as `main`) |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- The `startup_failed` reason is left to PROJ-1113 (startup failures recorded without a reason), which owns that path.

## Left undone

- Release of the server (release owner) and moving both machines back to tools from `main` (owner).
