# The separate Inbox and Notifications pages are removed

## Context

The project is pre-launch, so there is no backward compatibility: replace and delete.

## Decision

Phase 5 deletes `src/app/(app)/inbox/` and `src/app/(app)/notifications/` with their tests and moves the components it keeps under My Work. It updates in the same PR:

- shortcuts (`go-inbox` points to `/my-work/inbox`)
- the More menu
- the home destination choices
- every link to `/notifications`

The API routes stay, because the new view reads them. `/settings/notifications` stays.

## Consequences

Old bookmarks get a 404. This is acceptable before launch.
