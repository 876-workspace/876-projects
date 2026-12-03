# One machine pings a shared subscription

## Context
hz-main and foxy-boxy share the same subscriptions. Both daemons would ping the same window.

## Decision
The keep-alive takes the same server lease per account reference that the usage reader takes (`lease` in `cli/src/daemon/usage-preflight.ts`). The machine holding the lease decides and pings. Accounts with status `disabled` or `suspended` are never pinged.

## Consequences
Pinging depends on account references matching across machines, which delegation-service Phase 3 fixes for agy.
