# Children are counted and not included

## Context

A Goal returns all its Issues, and a Run all its attempts.

## Decision

- In the summary, a list inside a record becomes `{ count, first }` with at most five entries of key, title and status.
- When there are more, the answer has the exact call that lists them.
- `view: "detail"` returns the lists as today, with at most 50 entries each and the same call for more.

## Rationale

Five entries answer most questions. The call answers the rest.

## Alternatives considered

- **Leave the lists out.** The agent would need a second call each time.

## Consequences

Code that read all children from a summary has to list them.
