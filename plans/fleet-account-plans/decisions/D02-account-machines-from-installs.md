# An account's machines are the machines with an install for it

Status: accepted · Owner, 2026-12-07

## Decision

`machines` on a fleet account is the set of machines with an `AccountInstance` for it. Quota windows observed on a machine no longer add that machine. An account with no installs lists no machines and shows "not signed in on any machine".

## Consequences

A machine that reads another machine's quota (collector) no longer appears to hold the account.
