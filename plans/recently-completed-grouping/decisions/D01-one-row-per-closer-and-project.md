# One row per closer and project in the last 24 hours

## Context

The earlier rule joined neighbouring closes with gaps of 60 minutes or less. It repeated the same closer and project whenever another project's close came between, or after an hour's pause. The rows also reached back further than the count line.

## Decision

A row is one closer (person, or model plus harness), and one project, over the rolling 24 hours. Its count is every distinct issue in that group and its time is the newest close. Rows and counts come from the same query result. The card shows the five rows with the newest closes. Closes with no known closer or no project stay as single rows.

## Rationale

It is the only rule under which the same model and project can never appear twice, and it makes the rows agree with the count line.

## Alternatives considered

- Keep the 60-minute gap but ignore closes from other projects: still repeats a model and project after a pause.
- Merge in the card: leaves the API wrong for every other reader.

## Consequences

This replaces the earlier rollup rule and the choice to show rows older than 24 hours. After a day with no closes the card is empty.
