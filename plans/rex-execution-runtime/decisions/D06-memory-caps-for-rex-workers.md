# Memory caps for Rex workers

## Context

`scopedWorkerCommand` (`processes.ts:72`) runs a worker in its own systemd scope with `MemoryMax` and `OOMPolicy=continue`, so an OOM kills the worker, not the daemon or the host. A Rex block started under the Rex user service has none of that.

## Decision

Recommended default, confirmed in Phase 1: the command handed to `rex run` is the same `scopedWorkerCommand(...)` output, so the harness runs in its own scope inside the block. If `systemd-run --user --scope` cannot run from inside the Rex service, fall back to capping the `rex.service` unit and record the change here.

## Consequences

Memory admission keeps meaning the same thing for both runtimes.
