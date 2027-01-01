# A spend limit belongs to an account and only warns

## Context

`usage.budget` covers an organization, team or project, and measures captured usage. A person with an API account thinks about that account's bill.

## Decision

- An account has an optional monthly limit: amount and currency. Its owner sets it. For an account without an owner, an organization administrator does.
- It is compared with the account's spend, which includes use outside Projects when the provider reports it.
- At 80% and 100% the owner gets a notice, once per month and step.
- It never refuses or stops work.
- The month is the UTC calendar month, as in the providers' reports.

## Rationale

The bill is per account.

## Alternatives considered

- **Use `usage.budget`.** It answers another question and would mix projects and accounts.

## Consequences

Both exist. The budget is about work, and the limit about an account. The guide explains it with one example each.
