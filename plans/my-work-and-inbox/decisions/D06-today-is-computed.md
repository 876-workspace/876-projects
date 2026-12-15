# Today is computed from existing data in this delivery

## Context

The merged draft proposed a personal focus list (`PersonalFocusItem` with planned date and position). Claude's review deferred it (O4).

## Decision

- Today is built only from existing records, in this order:
  1. **Needs you**: Inbox items that need action, plus decisions waiting on me.
  2. **In progress**: my Issues in a `started` category.
  3. **Delegated**: Issues my agents are working on or have finished for review.
  4. **Due**: overdue and due within 7 days.
  5. **Agenda**: today's and tomorrow's events and reminders.
  6. **Completed today**: by me and by my agents.
- Ordering is fixed and explained (no hidden scoring). Empty sections are hidden.

## Consequences

No new table now. Pinned focus, planned dates and a daily plan ritual are later Issues (D14).
