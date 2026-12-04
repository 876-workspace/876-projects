# Run creator on plan import, delegation and agent sessions

Issue: PROJ-303 · Plan: Projects statistics and insights, corrective Brief for Phase 1 and Phase 2 · Worker: Codex Sol medium

## Objective

Every new Run records the human who caused it in `Run.createdByUserId`, and existing Runs are backfilled where the creator can be derived. My Work's "Created by me or my agents" and "My agents' work" sections, and the `executions-*` metrics with a user scope, find agent work through this field. Today it is null on most paths, so those sections miss most agent work.

Also fix one access gap in the `goals-open` metric.

## Where you work

Only in `/root/wt/projects-insights` (branch `feat/projects-insights`). Other workers are editing web files under `src/` (insight tiles, list view headings). Edit only the files named below plus their tests. Do not commit, push, stash or reset.

## Current code (verified 2026-12-04)

- `apps/api/src/http/session-auth.ts:52` `getActorUserId(req, res)` returns the session user; returns `null` whenever `res.locals.projectsDelegation` is set (a delegated worker); otherwise accepts `x-actor-user-id` only from a `service` credential.
- `apps/api/src/http/internal-auth.ts:84` sets `res.locals.projectsDelegation = { executionId, tokenId, claims }` for a delegated worker token.
- `apps/api/src/modules/delivery/delivery.plan-import.ts:1188` calls `deliveryService.createRun(organizationId, issueId, { title, sourceRef, planId, planRevisionId, executionPattern })` with no `createdByUserId`.
- `apps/api/src/modules/delivery/delivery.controller.ts:335-339` fills `createdByUserId` from `getActorUserId` unless the body sets it.
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts:148` passes `createdByUserId: actorUserId ?? null` to `findOrCreateOpenRunForIssue`.
- `apps/api/src/modules/agent-sessions/agent-session.service.ts` `ensureActiveRunForSession` (line 965) takes `options.createdByUserId`; callers at lines 1179 and 1213 pass the value from `getActorUserId`. An agent session that joins an existing open Run keeps that Run's creator, including null.
- `Run` (`apps/api/prisma/schema/delivery.prisma:51`) has `createdByUserId String?`. `Execution` has `runId`.
- `apps/api/src/modules/statistics/statistics.repository.ts` `countOpenGoals`: with a `project` scope it filters `projectId = scope.id` and ignores `input.access`, so a restricted caller gets a count for a Project they cannot read.

## Rules

1. **One resolver.** Add `resolveRunCreatorUserId(req, res): Promise<string | null>` next to `getActorUserId` (or in the delivery module if it needs the repository). Order:
   1. `getActorUserId(req, res)` when not null.
   2. Delegated worker: load the Execution `res.locals.projectsDelegation.executionId`, then its Run, and return that Run's `createdByUserId` (the worker acts for whoever launched its parent run). One query with a `run` select, tenant-filtered.
   3. Otherwise `null`.
   Don't change what `getActorUserId` returns; other callers rely on it.
2. **Plan import** passes `createdByUserId` from the resolver into `createRun`. Thread it through the import input from the controller; don't read request objects inside `delivery.plan-import.ts`.
3. **`createRun` endpoint, managed delegation and agent session start/update/claim** use the resolver instead of `getActorUserId` for the run creator only.
4. **Joining an open Run whose creator is null** sets it to the resolved user when one exists (one conditional `updateMany` where `createdByUserId IS NULL`). Never overwrite a non-null creator.
5. **Backfill** as a Prisma migration under `apps/api/prisma/migrations/` (SQL only, additive, idempotent): for Runs with `created_by_user_id IS NULL`, set it from the earliest of, in order:
   - the Run's parent Execution's Run creator, if Runs record a parent execution (check the schema; skip if no such column);
   - the `creator_user_id` of the Run's Issue.
   Leave the rest null. Report how many rows each step would touch: you cannot query the database, so state the SQL and say "not run".
6. **`goals-open` access:** with a `project` scope and a restricted caller, return 0 when `scope.id` is not in `input.access.projectIds`. Add a test.

## Tests

- Resolver: session user wins; delegated worker returns the parent run's creator; delegated worker whose run has no creator returns null; service credential with header returns the header.
- Plan import, `createRun`, managed delegation and agent session paths each record the creator (mock repository, assert the `createdByUserId` written).
- Joining an open Run with a null creator sets it once; a non-null creator is never changed.
- `countOpenGoals` restricted project scope.

Run with `eight76 heavy --class test -- npx vitest run <files> --maxWorkers=1` in `apps/api`, database URLs set to `postgresql://invalid:invalid@127.0.0.1:9/none`. Type-check changed files one by one if the whole-project `tsc` runs out of memory, and say so.

## Report

Write `plans/projects-insights/reports/18-run-creator-on-every-path.md`: what changed, the migration SQL, each check as command and result, and what is left. Then call `execution.report` and `projects_session end`.
