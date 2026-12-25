# What the ring shows for an API account

## Context

The ring shows the used share of a limit. Spend has no share without a limit.

## Decision

| Account | In the ring |
| --- | --- |
| The owner set a monthly limit | Spend ÷ limit |
| The provider's key has its own limit (OpenRouter) | The fuller of the two |
| Only a balance | Not counted. The card shows the balance |
| Neither | Not counted. The card shows the spend |

- A person whose only accounts are without a share sees the month's spend as text in the place of the ring: "$42". It has no arc and no warning colour.
- The ring stays one number: the fullest share of all counted accounts. Shares are never averaged, and spend of several accounts is added only in the sheet and only in one currency.

## Rationale

A made-up limit would make the colour meaningless.

## Alternatives considered

- **Compare with last month.** Spending more is not the same as running out.

## Consequences

The sheet suggests a limit to owners who have none, once.
