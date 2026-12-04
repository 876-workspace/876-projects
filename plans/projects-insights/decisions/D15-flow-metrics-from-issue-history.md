# Flow metrics come from Issue timestamps and Issue events

## Decision

- Cycle time = `completedAt - startedAt`; lead time = `completedAt - createdAt`; both for Issues completed in the window, reported as median and 85th percentile in seconds.
- Time in status uses `IssueEvent` rows of type `status-changed`.
- Reopened Issues come from `reopened` events.
- Scope added or removed per Project comes from Issue creation, `project-changed` events and cancellation.
- Before the first recorded event for a tenant, a period is `unavailable` with code `metrics/no-history`, never zero.
- No new history tables or snapshot jobs.
