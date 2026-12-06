# OPEN: Scope Ideas and Research to the Organization with an optional Project link

Status: Proposed (draft for orchestrator and owner review)

## Context

`Capture` in `apps/api/prisma/schema/capture.prisma` is tenant-scoped (`tenantId`) with an optional `projectId`. Goal `ideas` states that capturing an Idea should need only a title, brief, and project, while some ideas (for example, cross-app provisioning profiles or organization-wide workflows) span multiple Projects or have no Project yet when first brainstormed.

## Decision

Store Ideas and Research at the Organization (`tenantId`) level with an optional `projectId` (and optional `teamId`). Require a Project only when promoting an Idea into a Project-scoped Issue or Plan (or when the user chooses a Project in the capture form). Surface both an Organization-wide `/ideas` and `/research` workspace and Project-filtered views at `/projects/[projectId]/ideas` and `/projects/[projectId]/research`.

## Rationale

- Matches how `Capture` and `Initiative` (Organization-wide Goals) already work.
- Lets the owner and agents jot down cross-product or early-stage thoughts without being blocked on picking a Project.
- Still supports fast filtering by Project and a Project-local tab for teams working inside one Project.

## Alternatives considered

- **Require `projectId` on every Idea and Research record:** Simpler project-access checks, but forces cross-project thoughts into an arbitrary Project or an "Inbox" dummy Project.
- **Organization-only with no Project field:** Loses the project context requested in PROJ-426 and makes Project-scoped views impossible.

## Consequences

- Authorization must check Organization membership for unassigned Ideas/Research and enforce `resolveProjectScope` when `projectId` is set (matching `apps/api/src/modules/captures/captures.routes.ts`).
- When a user captures from inside `/projects/[projectId]/ideas`, `projectId` pre-fills automatically.
