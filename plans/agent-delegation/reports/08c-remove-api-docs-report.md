# Phase 08c report — Remove old API routes; docs sweep

Status: complete
Worker: claude / Sonnet 5.5 / default
Started: 2026-11-09 03:05 UTC Ended: 2026-11-09 03:16 UTC

## Summary

The API no longer serves the dispatch queue, `delegation-prepare`, the claim exchange or `orchestration-status`. Their services, repository functions, schemas, controllers, routes, worker-authorization rules, one error code and two id prefixes are deleted. Ending an orchestrator session no longer checks for unfinished dispatch items (nothing can create them any more). Every endpoint the daemon, hooks, MCP and SDK call is untouched (delegation token issue/verify/revoke/refresh, runtime-binding, runtime-update, access requests, `delegations`, route health, notices, executions, reports). No table or migration changed; the four unused models carry the requested comment and the Prisma client was regenerated. Docs and skills that named `eight76 agent run` or `orchestration_status` now describe `delegate` / `eight76 delegate` or native launch with the Brief id in the prompt.

## Changes

| Path | Change |
| ---- | ------ |
| `apps/api/src/modules/delivery/delivery.dispatch-service.ts`, `delivery.dispatch-repository.ts`, `delivery.dispatch-schemas.ts` | Deleted. |
| `apps/api/src/modules/delivery/delivery.prepare-service.ts` | Deleted (`prepareDelegation`, `exchangeDelegationClaim`). |
| `apps/api/src/modules/delivery/__tests__/delivery.prepare-service.test.ts` | Deleted. |
| `apps/api/src/modules/delivery/delivery.routes.ts` | Removed `POST /delivery/runs/:runId/delegation-prepare`, `POST /delivery/delegation-claims/exchange`, and the eight `/delivery/runs/:runId/dispatch/*` routes. |
| `apps/api/src/modules/delivery/delivery.controller.ts` | Removed the 10 matching handlers and their imports. |
| `apps/api/src/modules/delivery/delivery.schemas.ts` | Removed `prepareDelegationBodySchema`, `PrepareDelegationBody`, `exchangeDelegationClaimBodySchema`. |
| `apps/api/src/modules/delivery/delivery.repository.ts` | Removed `createDelegationClaim`, `consumeDelegationClaim`, `replaceDelegationClaim`, `exchangeDelegationClaim` and the imports they alone used. |
| `apps/api/src/modules/delivery/delivery.worker-authorization.ts` | Removed rules for dispatch routes, `delegation-prepare` and `orchestration-status`. |
| `apps/api/src/modules/agent-sessions/agent-session.{routes,controller,service}.ts` | Removed `GET /delivery/agent-sessions/:sessionId/orchestration-status` and `orchestrationStatus`; removed the `runDispatchItem` check in `end`. |
| `apps/api/src/modules/agent-sessions/agent-session.service.test.ts`, `agent-session.repository.test.ts` | Removed the orchestration-status test, the unfinished-dispatch test and the dispatch mocks. |
| `apps/api/src/modules/delivery/__tests__/delivery.foundation.integration.test.ts` | Removed the five dispatch-queue tests, the concurrent-prepare test and the three claim tests, with their imports. |
| `apps/api/src/http/errors.ts` | Removed `agent-sessions/unfinished-dispatch` and `projects/delegation-mcp-unavailable`. |
| `apps/api/src/http/internal-auth.ts` | Dropped the `/dispatch/` branch of the missing-scope hint. |
| `apps/api/src/platform/ids.ts` | Removed id prefixes `dispatchItem` (`dqi_`) and `dispatchAttempt` (`dqa_`). |
| `apps/api/prisma/schema/delivery.prisma` | Comment only above `RunDispatchSupervisor`, `RunDispatchItem`, `RunDispatchAttempt`, `DelegationClaim`: "Unused since agent delegation (plans/agent-delegation); drop only with explicit approval." |
| `docs/projects/mcp-agent-guide.md` | Removed `orchestration_status`; "launcher" wording now names the worker preamble from `delegate` and the agent daemon. |
| `docs/architecture/projects-live-view-v2.md` | Cross-harness children use `eight76 delegate` / the `delegate` tool instead of `eight76 agent run`. |
| `.agents/skills/delegation/SKILL.md` | Workers start with `delegate` / `eight76 delegate`. |
| `.agents/skills/delegation/references/cli.md` | Every `eight76 agent run <harness> --run … -- <cmd>` example is now the native `<cmd>`; intro explains managed vs native launch (`876 brief: <id>` in the prompt). |

## Contracts added or changed

- API endpoints removed: `POST /delivery/runs/:runId/delegation-prepare`, `POST /delivery/delegation-claims/exchange`, `POST|GET /delivery/runs/:runId/dispatch/items`, `POST /delivery/runs/:runId/dispatch/{config,claim,supervisor}`, `POST /delivery/runs/:runId/dispatch/items/:itemId/{heartbeat,finish,retry}`, `GET /delivery/agent-sessions/:sessionId/orchestration-status`.
- Error codes removed: `agent-sessions/unfinished-dispatch`, `projects/delegation-mcp-unavailable`.
- Behaviour change: `POST /delivery/agent-sessions/:id/end` with `outcome: completed` for an orchestrator now checks only unfinished children (acknowledgements), not dispatch items.
- Database: none (tables, columns and migrations untouched).

## Decisions taken during implementation

- Callers checked before removal: `grep` over `sdk/src`, `cli/src`, `mcp/src`, `src` found no call to any removed path (08a/08b already removed the clients). `delegation.bind`/`runtimeUpdate`, `delegations.*`, route health and access-request endpoints stay.
- The unfinished-dispatch guard was removed rather than kept: no code creates dispatch items now, so it could never fire.
- Kept the `Run.dispatchConcurrency/dispatchProfiles/dispatchPolicy` columns (tables untouched per D17).
- `docs/implementation/standalone-decoupling/inventory.json` lists the deleted API files with digests; it is a frozen extraction snapshot and was left alone.
- Left the `.agents/skills/delegation/references/cli.md` historical quota/model prose as is; only invocation forms changed.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api generate` | Prisma Client 7.9.1 generated | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__ src/modules/agent-sessions` | 44 files passed, 9 skipped (DB suites); 699 tests passed, 96 skipped | observed |
| `pnpm test:api:delivery-db` (container `876-projects-issues-test-postgres` up) | 14 of 15 files, 134 of 135 tests passed, including `delivery.foundation.integration.test.ts`; 1 failure in `delivery.reports.integration.test.ts` (backfill script test runs `src/server/scripts/backfill-execution-reports.ts`, but the script lives at `src/scripts/`); not related to this chunk | observed (pre-existing failure) |
| `pnpm exec eslint <changed api files>` | 0 errors; warnings are pre-existing unused vars | observed |
| `pnpm exec prettier --write <changed files>` | applied (docs tables reflowed) | observed |
| `pnpm check:instructions` | passed (53 rule files, 6 indexes) | observed |
| Brief grep `agent run\|worker_delegate\|delegation_prepare\|delegation_bind\|execution_delegate\|dispatch_enqueue\|__supervise` over `cli/src mcp/src sdk/src apps/api/src src` | only `cli/src/cli.test.ts` (asserts the removed `agent __supervise` prints usage) | observed |
| API / web / SDK typecheck | types not checked on this host; changes re-read for unused imports and leftover references (eslint clean of errors) | not run |

## Out-of-scope edits

none (`ids.ts`, `internal-auth.ts` are inside `apps/api/src`; `.agents/**` is named by the chunk).

## Not done / remaining work

- Dead code left because it is part of execution create rather than a removed surface: the `exclusiveTask` option and `TaskAlreadyDelegatedError` path (`delivery.execution-service.ts` `createExecution` options, `delivery.repository.ts` `createExecution`, error `projects/task-already-delegated`) had `prepareDelegation` as the only caller. Remove in a follow-up if desired; the covering integration test was deleted with the prepare flow.
- `delivery.reports.integration.test.ts` references `src/server/scripts/backfill-execution-reports.ts` (wrong path; script is `src/scripts/backfill-execution-reports.ts`). Pre-existing.
- `sdk/src/resources/agent-routing.test.ts` still fails on `profilesByRole: {}` (noted in 08b, owner: phase 05).
- `launchSource: 'delegation-prepare'` is no longer written; existing rows keep it (no enum).

## Notes for later phases

- Web `src/` has no references to removed SDK methods; `src/features/agents/presence/*.test.*` matched only "agent running" fixture text.
- Generated Prisma client (`apps/api/src/db/generated`) still contains the four unused models by design.

## Orchestrator review

Verdict: **accepted** (2026-11-09; implemented by a Sonnet subagent).
The one delivery-db failure (`delivery.reports.integration.test.ts` points at `src/server/scripts/…`) exists on `main` since 6b2bdbf2 and is not caused by this run. Follow-up (11a or later): remove the now-dead `exclusiveTask` / `projects/task-already-delegated` path in execution create. SDK `agent-routing.test.ts` expectation fixed by the orchestrator (`profilesByRole: {}`).
