# Goals can contain other Goals

Issue: PROJ-98. One phase, implemented by Codex gpt-6.2-sol high.

## Outcome
A Goal can have one parent Goal (same project, one level). A parent's progress rolls up
its own Issues plus every child Goal's Issues. The Goal page lists child Goals with progress.
The API, SDK and MCP goal read/write accept and return `parentGoalId`.

## Design
- Schema: `Goal.parentGoalId String? @map("parent_goal_id")`, self relation
  `parent`/`children`, `onDelete: SetNull`, index `[tenantId, parentGoalId]`. Additive migration.
- Validation at the service boundary (work-structure): parent exists, not deleted, same
  tenant and project, not itself; parent must have no parent; a Goal with children cannot
  be given a parent (one level). Clearing with `null` allowed.
- Progress: `goalProgress` counts Issues whose goalId is the Goal or any non-deleted child.
  Response adds `childGoals: [{id,key,name,status,progress}]`, plus `parentGoalId`.
- Surfaces: API schemas/serializers, `sdk/src` types, `mcp/src` goal handlers, web
  `src/features/projects/goal-detail.tsx` child Goals section and parent picker on edit.
- No version fields, no compat aliases.

## Verification
Scoped vitest for work-structure, sdk, mcp and goal-detail; api typecheck; prisma validate.
