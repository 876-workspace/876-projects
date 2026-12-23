# Read behind the usage summary

## Context

The summary route calls `fleet.retrieve`, which loads machines, bindings, locks and executions that the summary never uses.

## Decision

Add `GET /delivery/fleet/accounts` and `projects.delivery.fleet.accounts()`. Both it and the full fleet read build accounts through one shared function. It returns stored readings and history, and never starts a provider read.

## Rationale

One function keeps the ring, the sheet and the Fleet page in agreement, while the small read skips the unrelated queries.

## Alternatives considered

- Compute the summary in the API: the web route already does this with a shared SDK function, and time zone wording belongs near the viewer.
- Add a flag to the fleet route: one route with two response shapes is harder to type.

## Consequences

The public `GET /api/usage/summary` path stays. Forecasts keep working because history is included.
