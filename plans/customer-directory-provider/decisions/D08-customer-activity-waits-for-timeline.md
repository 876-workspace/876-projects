# Customer activity waits for the shared activity timeline

Status: accepted (orchestrator, 2026-12-15)

## Context

The platform standard requires changes to appear in the resource's activity timeline the same way for both providers. Projects has no shared activity timeline for records yet (PROJ-864, open); Issue history is specific to Issues (`recordIssueActivity`, `apps/api/src/modules/issues/issues.service.ts:3942`). Hosted Billing already keeps customer activity.

## Decision

This plan records no customer activity in Projects. The Customers Goal may close with this one row of the standard open, linked to PROJ-864.

## Removal condition

When PROJ-864 merges a shared activity timeline, file an Issue under this Goal to record customer create, update and archive events through it for both providers, and remove this Decision.

## Consequences

Local customer changes have only `createdAt` and `updatedAt` until then.
