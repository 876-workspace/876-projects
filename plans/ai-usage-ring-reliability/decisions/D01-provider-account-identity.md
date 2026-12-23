# Identity of a provider account

## Context

The same Claude accounts are signed in on both machines and must appear once. `resolveAccountRefFromParts` (`cli/src/daemon/accounts.ts:514`) returns a saved `accountRef` before it reads any identity. One machine has a 12-character reference saved for claude4, copied from output that prints shortened references, so claude4 became a second, failing account.

## Decision

The identity read from the sign-in decides the reference. A saved reference is used only when no identity can be read and it is a full 64-character lowercase hex value. The server refuses any other form. Commands print the full reference.

## Rationale

The provider's own account id is the only value that is the same on every machine.

## Alternatives considered

- Correct the one saved value by hand: it would return the next time someone copies a shortened reference.
- Match accounts by label: labels are chosen per machine and prove nothing.

## Consequences

A saved reference can no longer override a readable sign-in. An account whose saved reference differed gets the computed one. Linked accounts (`linkId`) keep their present rule.
