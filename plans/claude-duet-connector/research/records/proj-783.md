TITLE: Goal status on the goal update operation
TYPE: Enhancement
SUMMARY: Let goal.update in the MCP server set a goal's status to open, completed or canceled, which the API already accepts.

## Current behaviour

The goal create and update schemas in `mcp/src/goal-tools.ts` have no status field. The API already accepts goal status open, completed and canceled (`goalStatusSchema` in `apps/api/src/modules/work-structure/work-structure.schemas.ts`). (read)

## Proposed change

Add `status` to goal.update so the `update_goal` connector tool can close or cancel a goal ("Close the Enterprise SSO goal; everything's shipped").

## Context

Gap 7; build plan step 3. Size: S (inferred).

## Acceptance criteria

- [ ] goal.update accepts status open, completed or canceled and the goal shows the new status in the app
