# Group by goal, then project

Supersedes the grouping plan's D01 (row identity: closer and project).

## Context

Rows group by closer, model, harness and project. The owner does not want a list of model names, and hiding the harness without regrouping would show twin rows. 83% of last week's closes have a goal.

## Decision

1. Group key: the issue's goal (`goal:<id>`); without a goal, its project (`project:<id>`); without either, the issue (`issue:<id>`).
2. A group of one or two stays as individual issue rows with their real titles.
3. Three or more become one rollup row. A project rollup reads "{n} issues completed in {project}" with a preview line of the newest title. A goal rollup is titled with the goal name and reads "{n} issues completed".
4. Closer, model and harness are never part of the key; they are attribution (D03).
5. When the goal itself completed in the window (Phase 3), the goal row replaces that goal's issue rows (D08).
6. A rollup carries at most 10 issues, newest first, plus the total count; the expanded list links to the rest.

## Rationale

A goal says what was achieved, a project says only where. One or two titled rows say more than "2 issues completed".

## Alternatives considered

Group by project only: simpler, but a project with three goals finishing at once reads as one undifferentiated count.

## Consequences

Row identity in the card changes to the group key, so open state survives refetches.
