# Work-first row anatomy

## Context

The owner dislikes "Claude Opus 5.6 closed 16 issues" and the green tick, wants the model logo and name kept, the harness logo removed, time on the left and faces with the team on the right, and likes imagery.

## Decision

Three lines per row at 390 px:

1. What: issue title, goal name, or "{n} issues completed in {project}". Two-line clamp.
2. Context: issue key and project; for rollups "Including "{newest title}" + {n-1} more"; for goals "Goal completed · {n} issues · {project}".
3. Meta: left, relative time then model logo and name; right, contributor faces or team mark, then the team or person name.

The project mark (`ProjectMark`, 20 px) sits where the tick was; goal and release rows use their type icon. The harness mark is removed from Home; harness stays in the API. "Closed" becomes "completed" throughout the card. The meta line never wraps under the right side: the right name truncates first, then the model name.

## Rationale

The project mark adds information and imagery in the space the tick wasted.

## Alternatives considered

Keep the tick and add a type icon: two marks, no information gain.

## Consequences

`ActorMark` and the `HarnessMark` import leave the card.
