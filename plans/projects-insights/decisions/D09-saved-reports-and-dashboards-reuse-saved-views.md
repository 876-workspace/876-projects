# Saved reports and dashboards reuse saved views

## Context

Saved and pinned reports and personal dashboards need storage. `SavedView` (`apps/api/prisma/schema/coordination.prisma:80`) already stores named, owned, scoped configurations: `subjectType` (a free string, today `issue|project|initiative`), `scopeType`, `scopeId`, `name`, `filters` (JSON), `display` (JSON), `position`, `visibility` (`personal|shared`) and `ownerUserId`.

## Decision

- A saved report is a `SavedView` with `subjectType = 'report'`, `filters` holding the report query spec (definition key, period, filters, columns, grouping, sort) and `display` holding the chart or table choice. It is never a stored result: opening it reruns the report.
- A pinned report is a saved report with `display.pinned = true`.
- A personal dashboard is a `SavedView` with `subjectType = 'dashboard'`, `display.tiles` holding an ordered list of `{ insightKey, scope, period, size }`, and `display.home = true` for the chosen Home dashboard.
- No new table and no migration. Validate the JSON with Zod schemas in the SDK on every write and read.

## Rationale

Same ownership, sharing and access rules as saved views, with no schema change while another branch is changing Prisma files.

## Alternatives considered

New `saved_reports` and `dashboards` tables: cleaner columns, but a migration and duplicate access code.

## Consequences

The saved-views service gains two subject types and their validators. A later move to dedicated tables is a data migration, not a contract change.
