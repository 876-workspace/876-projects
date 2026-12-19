# Memory caps travel inside the recipe command

## Context

`scopedWorkerCommand` (`processes.ts:72`) runs a worker in its own systemd scope with `MemoryMax` and `OOMPolicy=continue`, so an out-of-memory worker dies alone.

## Decision

Recommended default, confirmed in Phase 1 (row 13): the recipe's command wraps the harness in the same scope, so Rex starts a capped process. With no memory gate before launch (D12), this cap is what protects the machine. If a scope cannot start inside a Rex block, cap `rex.service` itself and record that here.
