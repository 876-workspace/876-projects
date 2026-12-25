# Steps are ordered and not one transaction

## Context

One call with several changes can fail in the middle. The records belong to different services in the API, each with its own checks.

## Decision

- Steps run in order, one after the other. The first failure stops the rest.
- The answer says for each step: done with its key, failed with the reason, or not started.
- Done steps stay. The answer holds the remaining steps, ready to send again.
- With an `idempotencyKey`, a repeated call does not repeat the steps that were done.
- Every step passes the same permission and record checks as a single call.

## Rationale

It is honest and needs no change in the API. An agent can continue from the answer.

## Alternatives considered

- **One database transaction.** It needs an API route that knows every record kind.
- **Go on after a failure.** Later steps often need the failed one.

## Consequences

A Goal can exist without its Issues for a moment, as with separate calls today.
