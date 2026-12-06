# OPEN: Evolve captures into Ideas rather than keeping a separate inbox

Status: Proposed (draft for orchestrator and owner review)

## Context

`apps/api/src/modules/captures/` and `apps/api/prisma/schema/capture.prisma` already implement a minimal capture inbox backed by `projects_captures`, exposed at `/inbox` (`src/app/(app)/inbox/page.tsx`), `sdk/src/resources/captures.ts`, and MCP operations `capture.create`, `capture.list`, `capture.promote`, and `capture.develop_into_plan`. The UI table column in `src/app/(app)/inbox/page.tsx` already labels rows `Idea`.

`Capture` has only three statuses (`inbox`, `promoted`, `discarded`), a single `promotedIssueId` column, no Research links, and a stub `POST /:captureId/plan` route that creates a Plan with hardcoded `{ title: 'Capture', body: 'Capture' }`.

Keeping `captures` alongside a brand-new `ideas` module would create two places where unpromoted thoughts live.

## Decision

Evolve the `captures` model and module into the Ideas module (`ideas`), migrating existing `projects_captures` rows into the new Idea schema (`inbox` -> `captured`, `promoted` -> `promoted`, `discarded` -> `parked`). Keep thin compatibility aliases on the existing `/captures` API routes, SDK `client.captures`, and MCP `capture.*` operations for one release cycle, then retire them.

## Rationale

- Eliminates split-brain between `/inbox` captures and `/ideas`.
- Preserves existing captures created through web, mobile, and MCP.
- Replaces the stub `POST /:captureId/plan` handler with a real promotion flow that copies title, brief, and attached research.

## Alternatives considered

- **Keep `captures` as a raw scratchpad and build `ideas` separately:** Adds an extra triage hop (`capture -> idea -> issue/goal/plan`) and confuses users and agents about where to record a thought.
- **Drop `captures` immediately without compatibility aliases:** Breaks existing MCP callers and SDK consumers using `capture.create` before agents and clients are updated.

## Consequences

- Existing `/inbox` redirects to `/ideas` (or renders the Ideas list filtered to `captured`).
- A one-time data migration maps `projects_captures` rows into `projects_ideas` (and backfills `promotedIssueId` into the promotion link table).
- `agent-configuration` feature flag `captures` either renames to `ideas` with a fallback reader or stays as an alias until retired.
