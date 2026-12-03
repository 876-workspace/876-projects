# Board and live view are organization-wide; queue and Fleet are personal

## Context
The board exists so orchestrators from several people don't collide on shared machines. Today it hides other members' private machines, so it can't do that.

## Decision
The board and the live view list the work of every member of the organization on machines shared with it, with each item's owner. Another member's private machine appears as "private machine" with its running count only. The queue lists only the viewer's own launch requests. The Fleet page lists only the viewer's own machines, subscriptions and harnesses.

## Consequences
`canSee` gains a board view mode. The queue endpoint filters by the viewer.
