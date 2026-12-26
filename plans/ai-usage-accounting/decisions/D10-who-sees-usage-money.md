# Who sees usage money

## Context

Accounts can be private to their owner. Usage amounts are now shown to everyone who can read the project.

## Decision

| Figure | Visible to |
| --- | --- |
| Tokens, completeness and API-price value | Everyone who can read the project, as today |
| Cash and subscription share | The account's owner and organization administrators |
| Name of a private account | The account's owner and organization administrators |

- For everyone else the API returns null for cash and share, and `restricted: true`.
- Usage of another person's private account still counts in project tokens. Its account group is named "Private account".

## Rationale

API-price value follows from public prices and the tokens, and says nothing about what a person pays.

## Alternatives considered

- **Hide all money.** The people who plan the work would lose the figure they use today.

## Consequences

The rule is enforced in the API service. Screens only show what they receive.
