# Choice of account is not made to get around a limit

## Context

With good readings it is tempting to move work to the next account of the same provider as soon as one is used up. Terms differ: Vercel bars several accounts that are used to get around limits, and Google forbids pooling between people.

## Decision

- This plan adds no function that changes the account of running work or opens accounts.
- It shows which accounts have room, and a person or their orchestrator chooses, as today.
- The registry has a field `manyAccounts` with what the terms say: allowed, forbidden or not stated. The connect step and the account page show it.

## Rationale

People have several accounts for good reasons, such as work and private use. Whether a use is allowed is their decision, and they need to know the rule.

## Alternatives considered

- **Automatic rotation.** It can cost people their accounts.

## Consequences

The launch rule that prefers an account with room stays as it is. It may need its own decision before other organizations use the product.
