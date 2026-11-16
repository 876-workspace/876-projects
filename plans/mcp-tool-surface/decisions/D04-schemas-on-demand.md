---
id: D04
status: proposed
date: 2026-11-16
decided-by: orchestrator (awaiting user)
---

# D04: Operation schemas on demand

## Status

Proposed (2026-11-16). Becomes accepted when the user approves the plan.

## Context

Most of the cost is in input schemas (`execution_create` 7.0K chars, `development_policy_update` 5.2K, …).

## Decision

- Outer schemas name `resource` and `action` as plain strings. They never enumerate operations or embed operation schemas.
- `projects_describe(resource, action)` returns the operation's canonical input schema and an example.
- The first invalid-input error for an operation on a connection includes that schema, so a model that skipped `describe` recovers in one retry.
- The server validates `input` against the operation's canonical Zod schema (two-stage validation). `withForgivingInput` behaviour is kept for the inner schema.

## Rationale

Pay for a schema only when it's used, and only once per connection.

## Alternatives considered

- *Discriminated union in `projects_write`*: the union of 120 write schemas is larger than today's surface.

## Consequences

One extra call before an unfamiliar write. Phase 6 measures the retry rate.
