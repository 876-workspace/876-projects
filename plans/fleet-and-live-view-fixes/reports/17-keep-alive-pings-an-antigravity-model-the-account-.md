# Keep-alive pings an Antigravity model the account does not offer: report

Issue: PROJ-1100. Branch: `fix/proj-1100-keep-alive-pings-an-antigravit`. Pull request: https://github.com/876-workspace/876-projects/pull/520 (into `main`).

## Summary

Keep-alive now pings the configured model when offered, else the lowest-effort offered model in the same bucket (`pickPingModel`). It stops pinging an account whose last ping needed sign-in until the usage reader reads it again (`signedOutSinceLastPing`). Lasting skips are logged once per change of reason, using notices the runner keeps across ticks.

## Changed files

- `cli/src/daemon/keepalive.ts`
- `cli/src/daemon/keepalive.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/keepalive.test.ts src/daemon/keepalive-command.test.ts src/daemon/accounts-keepalive-command.test.ts` | 53 passed |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- "Cheapest" uses the effort suffix as the cost order, since the catalog carries no per-model prices.

## Left undone

- The server-side keep-alive setting keeps its configured model; the fallback is not saved back.
