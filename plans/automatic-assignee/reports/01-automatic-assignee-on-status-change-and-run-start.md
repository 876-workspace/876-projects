# Automatic assignee on status change and Run start

Brief: `01-automatic-assignee-on-status-change-and-run-start` (`impbrf_01a24da2491c70979d65f3002843f054`)  
Execution: `agex_01a24db1c82575a1acd18b134600662d`  
Issue: PROJ-659 · Decisions: D01, D02

## Summary

Implemented server-side automatic assignee resolution for unassigned Issues worked by agents, API callers, or MCP callers, wired into `issues.service.ts` `update()`, delivery transitions (`transitionForDelivery`, `advanceForDelivery`, `moveForClaim`), and the Run start path in `delivery.service.ts` (`createRun` and `updateRun`). Reused existing `PreferenceValue` project settings storage for the boolean `autoAssignAgentWork` setting (default `true`, no schema change or migration). Confirmed the serialized Issue and MCP tool result return the final `assigneeUserId`.

## Changes

- **Automatic assignee resolution (`apps/api/src/modules/issues/issues.auto-assignee.ts`)**:
  - Added `resolveAutomaticAssignee({ existing, body, context, status })` returning `Promise<string | null>`.
  - Enforces D02 guards: returns `null` when `existing.assigneeUserId` is already set, when `body.assigneeUserId !== undefined` (explicit `null` preserves unassigned), when the caller is a person using the web app, when the status change/trigger does not qualify, when no human can be resolved, or when `autoAssignAgentWork` is `false`.
  - Enforces D01 precedence: Run creator (`Run.createdByUserId` for the acting session/Run) first, then human owner of the token making the call (`tokenOwnerUserId`). Rejects synthetic/agent/service identities (`local-operator`, `agex_*`, `automation:*`).
  - Added `AUTO_ASSIGN_AGENT_WORK_SETTING_KEY = 'autoAssignAgentWork'` and `AUTO_ASSIGN_AGENT_WORK_PREFERENCE` (boolean, default `true`, scoped to `organization`, `team`, `project`).
  - Added `shouldAutoAssignForStatus`, `automaticAssigneeReason`, and `buildAutomaticAssigneeMetadata` producing `{ automatic: true, reason, sessionId?, runId? }`.
- **Repository lookups (`apps/api/src/modules/issues/issues.repository.ts`)**:
  - Added `findExecutionRunContext(organizationId, executionId, tx?)` to resolve `{ runId, createdByUserId }` (including inside open transactions).
  - Added `isAutoAssignAgentWorkEnabled(organizationId, projectId)` backed by existing `PreferenceValue` storage via `preferences.resolveForProject` (default `true`, no new table or migration).
- **HTTP caller extraction (`apps/api/src/modules/issues/issues.controller.ts`)**:
  - Extended `mutationContext(req, res)` to extract `sessionId` (from `projectsDelegation.executionId`, `x-876-agent-session`, or `x-issue-actor-id`), `runId` (from `projectsDelegation.claims.runId`), and `tokenOwnerUserId` (from verified `projectsAuth.userId` excluding `local-operator`, or `x-actor-user-id` only on non-delegated service credentials), leaving verified web/mobile person sessions (`getSessionUserId(res)`) unaffected (`createSource: undefined`).
- **Issue update and agent session start wiring (`apps/api/src/modules/issues/issues.service.ts`)**:
  - Integrated `resolveAutomaticAssignee` into `updateWithoutOutbound()` in the same transaction as the status update: sets `updateParams.assigneeUserId`, emits one `assigned` history event with `{ automatic: true, reason, sessionId?, runId? }`, includes `'assigneeUserId'` in the single `work-item.updated` outbox event, updates `issue.team_changed` metadata, and includes the assignee in `collaboration.ensureFollows`.
  - Short-circuits auto-assign-only no-op calls (`context.autoAssign` with empty body when no assignee is resolved) so already-assigned Issues or disabled projects emit zero DB writes, events, or outbox notifications.
  - Wired `transitionForDelivery`, `advanceForDelivery`, and `moveForClaim` (agent session start via `claimIssue`) through `updateWithoutOutbound()` in the same transaction, including when an Issue is already in a started state and still unassigned.
- **Run start wiring (`apps/api/src/modules/delivery/delivery.service.ts`)**:
  - In `createRun`, when `row.createdByUserId` is present, calls `issues.update(organizationId, issue.id, {}, { actor: { type: 'system' }, createSource: 'api', autoAssign: { reason: 'run-started', runId: row.id, runCreatorUserId: row.createdByUserId } })`.
  - In `updateRun` (transition to `implementing`), passes `{ type: 'agent', id: root.id }` and `autoAssign` context (`reason: 'run-started'`, `runId`, `sessionId`, `runCreatorUserId`) into the existing `issues.transitionForDelivery` call in the same transaction.
- **Tool result confirmation**:
  - Confirmed `serializeIssue` (`apps/api/src/modules/issues/issues.serializers.ts:249`) returns `assigneeUserId: row.assigneeUserId`, and MCP `handleIssueUpdate` (`mcp/src/handlers.ts:1347` + `mcp/src/format.ts:181-182`) returns `result.data` and formats `Assignee: @${issue.assigneeUserId}` without changes to `mcp/` or `sdk/`.
- **Tests**:
  - Added `apps/api/src/modules/issues/__tests__/issues.auto-assignee.test.ts` (17 tests) covering every row of the behaviour table, Backlog -> In progress, In progress -> In review, `autoAssignAgentWork` off, single history event and single outbox/follow notification in one transaction, two agents on one Issue where the first assignment sticks, `moveForClaim` on both `todo` and already-started unassigned Issues, Run start positive and no-op cases, precedence and synthetic-identity rejection, and `mutationContext` extraction.
  - Added Run start tests in `apps/api/src/modules/delivery/__tests__/delivery.test.ts` for `createRun` (with and without creator) and `updateRun` (`implementing` transition).
  - Updated repository mocks in `apps/api/src/modules/issues/__tests__/issues.test.ts` and `apps/api/src/modules/issues/__tests__/issue-transitions.test.ts` with `findExecutionRunContext` and `isAutoAssignAgentWorkEnabled`.

## Changed files

- `apps/api/src/modules/issues/issues.auto-assignee.ts` (new)
- `apps/api/src/modules/issues/issues.controller.ts`
- `apps/api/src/modules/issues/issues.repository.ts`
- `apps/api/src/modules/issues/issues.service.ts`
- `apps/api/src/modules/issues/index.ts`
- `apps/api/src/modules/issues/__tests__/issues.auto-assignee.test.ts` (new)
- `apps/api/src/modules/issues/__tests__/issues.test.ts`
- `apps/api/src/modules/issues/__tests__/issue-transitions.test.ts`
- `apps/api/src/modules/delivery/delivery.service.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.test.ts`
- `plans/automatic-assignee/reports/01-automatic-assignee-on-status-change-and-run-start.md` (new)

No changes were made to `src/`, `sdk/`, `cli/`, or Prisma schema/migrations.

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Generate gitignored Prisma client in worktree | `pnpm --dir apps/api generate` | Passed (Prisma Client 7.9.1 generated) | observed |
| Automatic assignee unit & service tests | `pnpm --dir apps/api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/issues/__tests__/issues.auto-assignee.test.ts` | Passed (1 file, 17/17 tests) | observed |
| Issue transition & claim move tests | `pnpm --dir apps/api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/issues/__tests__/issue-transitions.test.ts` | Passed (1 file, 32/32 tests) | observed |
| Issues service & routes unit tests | `pnpm --dir apps/api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/issues/__tests__/issues.test.ts` | Passed (1 file, 103/103 tests) | observed |
| Delivery Run start & title tests | `pnpm --dir apps/api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/delivery/__tests__/delivery.test.ts src/modules/delivery/delivery.run-titles.test.ts` | Passed (2 files, 92/92 tests) | observed |
| ESLint on changed files only | `pnpm --dir apps/api exec eslint --config eslint.config.mjs src/modules/issues/issues.auto-assignee.ts src/modules/issues/issues.controller.ts src/modules/issues/issues.repository.ts src/modules/issues/issues.service.ts src/modules/issues/index.ts src/modules/issues/__tests__/issues.auto-assignee.test.ts src/modules/issues/__tests__/issues.test.ts src/modules/issues/__tests__/issue-transitions.test.ts src/modules/delivery/delivery.service.ts src/modules/delivery/__tests__/delivery.test.ts` | Passed (exit 0, 0 errors/warnings) | observed |
| Full API test suite | — | Skipped per Brief ("Do not run the whole API suite") | not-run |
| Repository `tsc` typecheck | — | Skipped per Brief ("do not run `tsc` on the repository") | not-run |

## Deviations

- **876 `docs.check` workflow refusal**: Calling `docs.check` returned `You may not check docs: project is outside the authorized scope` under the delegated worker credential (`projects_context` also reported `No docs requirements are predicted from the scope paths`). No documentation pages were modified; the orchestrator can run `docs.check` with full project scope if needed.
- **`autoAssignAgentWork` preference registration**: Because `sdk/` is out of scope for this Brief, `AUTO_ASSIGN_AGENT_WORK_PREFERENCE` is defined in `apps/api/src/modules/issues/issues.auto-assignee.ts` and resolved against the existing `PreferenceValue` table through `preferences.resolveForProject`. Exposing it in the public Preferences catalog (`sdk/src/preferences/catalog.ts`) for settings UI editing can be done in the follow-up UI/SDK change without any database migration.

## Known limitations

- `createRun` in `delivery.service.ts` creates the Run via `repository.createNumberedRun` (which owns its own transaction) and then invokes `issues.update()` immediately afterward; `updateRun` (`implementing` transition) and `moveForClaim` (agent session start) execute automatic assignment inside the same database transaction as the status/claim write.
- Pre-existing unrelated tests in `apps/api/src/modules/issues/__tests__/issue-links.test.ts` fail when run without a live database due to `liveClaimsForIssues` querying `prisma.issueClaim.findMany()` (not modified by this Brief).
