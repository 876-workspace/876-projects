# Keep-alive runs in the daemon, off by default, turned on per person

## Context
Three cron scripts on one machine keep windows running. They drifted: one account of three is pinged, and the Gemini script pings nothing. Nobody else can use them.

## Decision
The eight76 daemon owns the keep-alive. An organization preference `usage.keepAlive.allowed` (default `false`) gates it, and a personal preference `usage.keepAlive.enabled` (default `false`) turns it on for one person's accounts. Both must be true. The owner sets both for themselves.

## Rationale
Every machine already runs the daemon and has the usage ledger. A preference reaches every machine without editing scripts.

## Alternatives considered
- Keep the crons: they drift and only run on hz-main.
- On by default: spends someone's quota without asking.

## Consequences
The crons are removed in Phase 5, after the daemon feature runs on both machines.
