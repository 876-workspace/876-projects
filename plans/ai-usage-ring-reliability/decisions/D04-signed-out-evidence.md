# Evidence that an account is signed out

## Context

`authRefusal` in `sdk/src/fleet-readiness.ts` marks an account signed out for any suspended sign-in route, even one install's refusal and even when a later reading succeeded. Two Antigravity accounts read correctly while shown as signed out. A failed read on one machine also marks a good reading taken on another.

## Decision

The newest evidence wins. A successful reading newer than a refusal means the account is signed in. A refusal for one install marks the account signed out only when no other install has a newer good reading. A failed read on a different machine does not mark a reading that is still fresh.

## Rationale

A successful reading proves that the account's sign-in works somewhere, which is what the ring and sheet report.

## Alternatives considered

- Expire refusals after a fixed time: a real sign-out would then look healthy.

## Consequences

Only the account's reported state changes. The refused install stays suspended for launches until that install signs in again.
