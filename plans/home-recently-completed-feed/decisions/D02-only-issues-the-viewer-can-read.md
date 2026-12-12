# Only issues the viewer can read

## Context

The 2026-12-06 decision showed finished executions from the whole organization to every viewer, including projects the viewer cannot read. Issue titles from private projects would leak the same way.

## Decision

The feed and its counts include only issues the viewer can read, using the same scope the Home open-issue lists use today: `readableTeamIdsFor(access.actor)` and `{ readableProjectIds, allowUnassignedWorkspace }` from `home-dashboard.service.ts`.

## Rationale

The card is a summary, not an audit view. It must not reveal what the Issues list would hide.

## Alternatives considered

Show hidden issues as "1 issue in a private project": still leaks timing and volume, and adds a special row.

## Consequences

"Everyone" means everything the viewer can read across the organization. Counts can differ between viewers.
