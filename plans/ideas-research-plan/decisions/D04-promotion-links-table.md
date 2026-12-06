# OPEN: Track promotions in a many-to-many link table instead of a single column

Status: Proposed (draft for orchestrator and owner review)

## Context

`Capture` currently has a single `promotedIssueId` column (`apps/api/prisma/schema/capture.prisma`), which prevents linking an Idea to a Goal, a Plan, or multiple Issues. Both PROJ-426 and Goal `ideas` require promoting an Idea to an Issue, Goal, or Plan while keeping the Idea intact and linked.

In practice, one broad Idea (such as "Application-specific provisioning profiles per industry") may first promote to a Goal or a Plan, or spawn multiple Issues across phases.

## Decision

Create a dedicated `projects_idea_promotions` link table storing `(id, tenantId, ideaId, targetType, targetId, promotedByUserId, promotedByExecutionId, createdAt)` where `targetType` is `issue | goal | plan`. Keep the Idea record after promotion, move its state to `promoted` on the first promotion, and allow linking additional targets later.

## Rationale

- Supports all three promotion targets (Issue, Goal, Plan) without sparse nullable FK columns.
- Allows a single Idea to spawn a Goal and a Plan, or multiple Issues, while showing every linked work item on the Idea detail page.
- Mirrors the polymorphic association pattern already used by `PlanAssociation` in `apps/api/prisma/schema/plans.prisma`.

## Alternatives considered

- **Three nullable columns (`promotedIssueId`, `promotedGoalId`, `promotedPlanId`) on `Idea`:** Limits each Idea to at most one of each target type and cannot represent multiple Issues promoted from one Idea.
- **Reuse `PlanAssociation`:** Only covers Plans, not Idea-to-Issue or Idea-to-Goal links.

## Consequences

- Promotion is idempotent per `(ideaId, targetType, targetId)` unique constraint.
- Deleting or archiving a target Issue/Goal/Plan does not delete the Idea; the UI renders a stale/deleted badge if a target is gone.
- Reverse lookups ("Which Idea did this Issue/Goal/Plan come from?") are indexed on `(tenantId, targetType, targetId)`.
