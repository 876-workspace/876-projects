# No bulk-close filter yet

## Context

The proposal warned that imports or reconciliation could flood the card. In 30 days closes came only from agents, run-finalize and people. The biggest bursts are run-finalize closing a delivered plan, which is real work. Imports and GitHub sync do not set `completedAt` today.

## Decision

No bulk filter now. Goal-or-project grouping already folds a burst into one row. When a sweep source starts stamping `completedAt`, its `closed` events carry a `system` actor id, and that id is excluded then.
