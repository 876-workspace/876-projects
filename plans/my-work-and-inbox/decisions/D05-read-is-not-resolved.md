# Reading an Inbox item does not resolve it

## Context

`Notification` has only `readAt`. Linear, GitHub, Plane and email clients separate seen from dealt-with.

## Decision

- An item has four states:
  - unread
  - read (opened)
  - done (`archivedAt`; leaves the Inbox, kept under "Done")
  - snoozed (`snoozedUntil`; hidden until then, then comes back unread)
- New columns:
  - `archivedAt`
  - `snoozedUntil`
  - `reason`
  - `actorType` and `actorId` (who caused it: user, agent execution, automation)
  - `groupKey` (subject, so ten comments on one Issue show as one row with a count)
- Opening an item marks it read. Done is an explicit action (swipe on the phone, `e` on desktop). "Mark all done" applies to the current filter.
- Items that need action (`agent.needs-*`, review requested, decision waiting) are done automatically when the underlying thing is resolved. Others stay until the person clears them.

## Consequences

An additive migration on `projects_notifications`. Old rows backfill `reason` from `kind`.
