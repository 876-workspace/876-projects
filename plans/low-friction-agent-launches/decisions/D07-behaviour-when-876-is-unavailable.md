# Behaviour when 876 is unavailable

## Context

876 must never block work, but one call can hold an agent for 50 seconds, and so can the next.

## Decision

- A read answers within 12 seconds and a write within 25. Named long operations keep their own limits.
- After two calls in a row fail because the API is unreachable or too slow, the server answers at once for 60 seconds: 876 is unavailable, carry on, and report it at the end. One trial call then decides whether to continue.
- A write that timed out is reported as "may have been saved". It is never repeated without an idempotency key.

## Rationale

Two failures separate one slow answer from an outage. 60 seconds is long enough to stop the waiting and short enough to notice the return.

## Alternatives considered

- **Shorter limits alone.** Twenty calls would still wait one after another.
- **Queue all writes locally.** Agents would act on records that do not exist yet.

## Consequences

A cold API that needs more than 12 seconds counts as a failure.
