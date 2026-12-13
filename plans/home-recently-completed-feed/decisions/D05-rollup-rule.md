# Rollup rule

## Context

Agents close many issues in bursts. Five plain rows would show one burst and nothing else.

## Decision

Walk closed issues newest first. A close joins the current group when it has the same actor (same user id, or same agent model and harness) and the same project, and closed 60 minutes or less after the next-newer close in the group. A group of two or more renders as one row: "{actor} closed {n} issues in {project}", time of the newest close, expandable to the issues. Show up to five rows after grouping. The server reads up to 200 closes to build them.

## Rationale

Actor plus project matches how a burst of agent work looks. A 60-minute gap keeps a working session together without merging a morning and an afternoon.

## Alternatives considered

- Group by actor only: merges unrelated projects.
- Fixed hourly buckets: splits a burst that crosses the hour.

## Consequences

The 60-minute gap and 200-close read are constants in the Home service, easy to tune. A group capped by the 200-close read shows the count it saw.
