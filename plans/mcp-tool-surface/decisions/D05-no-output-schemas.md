---
id: D05
status: proposed
date: 2026-11-16
decided-by: orchestrator (awaiting user)
---

# D05: No output schemas; summary-first results

## Status

Proposed (2026-11-16). Becomes accepted when the user approves the plan.

## Context

Every tool declares an `outputSchema` (~746K chars in total). The context tools return very large objects.

## Decision

- No tool declares `outputSchema`. Results are short text plus `structuredContent`.
- `view: summary` is the default: identifiers, title, status, counts, next action. `detail` and `fields` give more. Lists default to 10 and cap at 50, with `cursor`.
- `projects_context` keeps each section under its summary form unless `view: detail` is passed; the default result targets ≤ 8,000 chars.

## Rationale

Output schemas cost definition tokens in clients that forward them and add nothing for the model. Big results cost tokens on every call.

## Alternatives considered

- *Keep output schemas for typed clients*: the SDK is the typed client; MCP serves models.

## Consequences

`withConformingOutput`'s schema use is removed; tests check text and `structuredContent` instead.
