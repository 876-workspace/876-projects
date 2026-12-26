# Budgets warn and never refuse

## Context

A budget in the mode `block-delegation` refuses a worker once the API-price value of subscription usage passes the amount, although nothing was charged.

## Decision

- A budget only warns. The mode and the refusal are removed.
- A budget measures cash. A person can choose API-price value instead.
- Requests with unknown funding are left out of the cash measure, and the warning states how many.

## Rationale

The owner decided that the orchestrator keeps the final say, and that usage figures never refuse a launch.

## Alternatives considered

- **Refuse on real cash.** It is still an estimate when no provider amount exists.

## Consequences

Stored budgets lose `mode` and gain `measure: "cash"` in a migration.
