# Daemon restart after a tools build

## Context

The daemon rebuilds its tools when `main` moves, then keeps running the code it started with. On 2026-12-21 both machines had a build with the usage reader fix and neither daemon was running it.

## Decision

After a successful build, and at each later check, the daemon compares its running commit with the installed one. When they differ and it is idle, it starts `eight76 daemon restart` through the installed launcher as a detached process. It tries once per installed commit.

## Rationale

The daemon already knows both commits, and a separate process can stop and start it safely.

## Alternatives considered

- Tell a person to restart: this is the present recommendation, and it was missed.
- Reload code in place: not dependable for a long-running Node process.

## Consequences

`eight76 daemon restart` becomes a command. A failed restart is logged and shown by the tools status instead of retried in a loop.
