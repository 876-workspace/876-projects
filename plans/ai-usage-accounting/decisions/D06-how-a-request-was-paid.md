# How a request was paid

## Context

Who paid is guessed today from the launch route. A subscription can also continue on paid credits in the middle of a session.

## Decision

Each record stores its account and its `funding`. The server decides in this order:

1. The reading itself says so, for example `credits`.
2. The route is a gateway: `gateway`.
3. The model runs on a local provider: `local`.
4. The account's kind is `subscription` or `api`: that value.
5. The account's kind is `install` and it has an active subscription: `subscription`.
6. Otherwise `unknown`.

| Funding | Cash |
| --- | --- |
| `subscription`, `local` | 0 |
| `api`, `gateway`, `credits` | Billed amount, or the API-price value marked as estimated |
| `unknown` | Not known, and never 0 |

## Rationale

The account is known at launch and more reliable than the route.

## Alternatives considered

- **Assume credits when a limit reads 100%.** No tool documents a field that proves it, so it would be a guess about money.

## Consequences

Extra usage credits of a subscription are not recognised until a tool reports them per request. The guide says so.
