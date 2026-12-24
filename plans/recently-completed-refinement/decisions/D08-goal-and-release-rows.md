# Goal and release rows

## Context

The owner wants goals, milestones and releases on the card. The glossary uses Goal; the milestone history in the UI hangs off goals, so milestone and goal are one type. No release rows exist in production yet.

## Decision

- Goal row: `Goal.completedAt` in the window, status completed, not deleted. Title is the goal name; context "Goal completed · {n} issues · {project}". Faces come from its issues' contributors (a cascaded completion records no person).
- Release row: `Release.status = 'released'` and `releasedAt` in the window. Title is `name`, context "Release · {version} · {project}". Actor from the release activity event, else `approvedByUserId`.
- Selection: up to two goal or release rows take reserved places; the rest of the five places go to issue and rollup rows; then all five sort newest first.
- A goal row present in the window removes that goal's issue rows and rollup.

## Consequences

Release rows show nothing until releases are published in Projects; GitHub release sync is a follow-up Issue.
