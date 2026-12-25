# Accounts that the ring counts

## Context

The ring shows the fullest limit of all visible accounts. With ten subscriptions, one that is used up on purpose keeps it red.

## Decision

Each person chooses per account: "In the ring", "In the list" or "Hidden".

- An account that the person owns starts in the ring. One that is shared with them starts in the list.
- The choice is a preference of the person and changes nothing for others or for launch advice.
- The ring shows the fullest limit of the accounts in the ring. When none is in the ring, it is empty and says why.

## Rationale

Only the person knows which plan matters to them.

## Alternatives considered

- **Leave out rarely used accounts automatically.** People could not tell why an account is missing.

## Consequences

Someone who sees many shared accounts today sees fewer in the ring after the change. The first visit explains it once.
