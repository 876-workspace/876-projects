# Reported spend replaces estimated spend

## Context

The same request can be in the provider's cost report and in captured usage. Adding both counts it twice.

## Decision

- For each account and UTC day, the provider's amount is used when there is one, and otherwise the captured cash.
- A day that the provider has not finished, the present day in most cases, uses the larger of the two and is marked "so far".
- An account's month is the sum of its days. It is `reported` when all past days are, `estimated` when none is, and otherwise `mixed`.
- One provider account can have several keys, people and tools. Its report covers all of them, also use outside Projects. The screen shows how much of it Projects captured: "Projects captured 41 of 63 USD".
- An account is matched by the account that the key belongs to, and never by its name.

## Rationale

The bill decides. The estimate fills the days without one.

## Alternatives considered

- **Replace single requests.** Reports are per day and have no request ids.

## Consequences

A day's amount can change when the provider reports it. The history keeps the last value of each source.
