# What counts as closed

## Context

Workflow states have a `category`. `issueLifecycle` sets `Issue.completedAt` when an issue enters a `completed` state and clears it otherwise, and writes a `closed` issue event (`issues.service.ts`, the `status-changed` block).

## Decision

An issue counts when its workflow state's category is `completed` and `completedAt` is set. Cancelled issues, archived issues and deleted issues are excluded. A reopened issue drops out because `completedAt` is cleared.

## Rationale

Cancelled and duplicate closes are noise in a view of what got done.

## Alternatives considered

Include cancelled with a separate mark: more rows for work that did not happen.

## Consequences

Ordering and windows use `completedAt`, not `updatedAt`, so an edit after closing does not move an issue to the top.
