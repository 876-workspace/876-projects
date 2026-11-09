# Phase 08 — Remove the superseded delegation mechanisms

Report: `plans/agent-delegation/reports/08-remove-superseded-delegation-report.md`
Decisions: D11, D17. Depends on Phase 07. Size: M.

## Objective

Exactly one delegation surface remains (D11). Everything the daemon/`delegate` path replaced is deleted from CLI, MCP, SDK and API code, with tests and docs updated. Database tables are **not** dropped.

## Remove

### CLI (`cli/src`)

- Commands `eight76 agent run`, `eight76 agent dispatch`, `eight76 agent __supervise` (`cli/src/cli.ts` ~980-990 and help text).
- `launch.ts` launch flow (`launchAgent`, `finalizeLaunch`, `startDelegationRefresh`, tracked-launch types) once every helper the daemon uses lives in `cli/src/daemon/*` (verify imports; move anything still needed — do not duplicate).
- `supervisor.ts`, `dispatch-supervisor.ts`, `delegation.ts` (`buildDelegatedLaunchRequest`, `buildWorkerAssignmentPrompt`), `auto-routing.ts` if unused after Phase 05, `registration.ts`/`sync.ts`/`projects.ts` parts used only by the removed flow (keep what the daemon or `eight76 sync`/`connect`/`setup`/`doctor` use).
- Their tests: `launch.test.ts`, `launch-hardening.test.ts`, `supervisor.test.ts`, `delegation.test.ts`, `delegation-refresh.test.ts`, `delegated-command.test.ts`, `auto-routing*.test.ts`, `registration.test.ts`, `fake-harness.integration.test.ts` — delete the ones whose subject is removed; port any still-relevant cases (exit classification, env scrubbing, secret redaction, harness command flags) to daemon tests first.
- Exports in `cli/src/index.ts` for removed symbols.

### MCP (`mcp/src`)

Tools: `worker_delegate`, `delegation_prepare`, `delegation_bind`, `delegation_runtime_update`, `execution_delegate`, `dispatch_config`, `dispatch_enqueue`, `dispatch_list`, `dispatch_retry`, `dispatch_start`, `delegation_token_create`, `delegation_token_revoke` — registrations, handlers, schemas, tool-policy entries, tests (`delegation-tools.ts/.test.ts`, `tool-definitions.ts`, `handlers.ts`, `schemas.ts`, `tool-policy.ts`, `coordination-tools.ts` only where it references these). Keep `agent_routing_get`, `agent_routing_config`, `access_request`, `access_request_get`, `access_grant`.
Also remove the MCP tool `orchestration_status` entirely (registration in `agent-session-tools.ts`, tool-policy entries, tests); `delegation_status` returns the same children with process status, work result and review state (see `plans/agent-delegation/guidance/tools.md`). Keep the API endpoint if `delegation_status` uses it.

### SDK (`sdk/src`)

Resource methods/types used only by removed tools/commands: dispatch queue methods in `sdk/src/resources/delivery.ts`, delegation prepare/claim exchange, `execution_delegate` client, dispatch contracts. Keep: execution create/update, delegation token issuance (daemon), runtime-binding/update, reports, attempts, delegations, route health, notices.

### API (`apps/api/src/modules/delivery`)

Routes, controllers, schemas, services and repositories used only by removed surfaces: `delivery.dispatch-service.ts`, `delivery.dispatch-repository.ts`, `delivery.dispatch-schemas.ts`, dispatch routes in `delivery.routes.ts`, `delegation-prepare`/claim-exchange routes and services, `execution_delegate`'s endpoint (if separate from execution create), references in `delivery.plan-service.ts`, `delivery.context-service.ts`, `delivery.worker-authorization.ts`, `delivery.controller.ts`, `delivery.schemas.ts`. Keep `issueDelegationToken`, runtime-binding, runtime-update, access requests.

- Leave Prisma models `RunDispatchSupervisor`, `RunDispatchItem`, `RunDispatchAttempt`, `DelegationClaim` and their migrations untouched (D17). Add a comment above each model: "Unused since agent delegation (plans/agent-delegation); drop only with explicit approval." Run `pnpm --filter @876/projects-api generate`.
- Errors in `errors.ts` used only by removed code: remove.

### Web (`src/`)

At plan time no UI file referenced dispatch/prepare/delegate SDK methods (`grep` was empty); re-check and remove any usage you find.

### Docs and scripts

Remove/replace mentions in `docs/**`, READMEs, `scripts/**` (e.g. `scripts/claude/allow-orchestrator-auto-mode.sh` already updated in Phase 07; check others), `.agents/**` guidance that mention removed commands/tools. Historical docs under `docs/history/` stay as they are.

### Leftover advice from the old launcher (from Phase 01 review)

`cli/src/api-version.ts` (`inspectMcpBuildCurrency`) and `eight76 mcp doctor` still recommend `PROJECTS_MCP_REFRESH=1 876-projects-mcp --doctor`, which belonged to the rebuilding wrapper. Replace it with `pnpm --dir <repo> agent-tools:build` and remove any `PROJECTS_MCP_REFRESH` handling.

## Method

1. Inventory first: `grep -rn` each removed symbol/tool/route across `cli mcp sdk apps/api src scripts docs .agents` and record the list in the report.
2. Delete leaf code first, then unused imports, then types; run the affected test suites after each package.
3. Anything ambiguous (used by something not listed here): keep it and list it under "Not done" with the user of it.

## Tests

- Full unit suites for the packages you changed, run one at a time: `pnpm --filter @876/agent-runtime test`, `pnpm --filter @876/projects-mcp test`, `pnpm --filter @876/projects exec vitest run src/resources src/guidance` (scope to what changed if the full SDK suite is too heavy — record what you ran), API: the delivery unit tests you touched + `pnpm test:api:delivery-db` when the container is up.
- MCP typecheck; CLI typecheck (try once).
- `grep -rn "agent run\|worker_delegate\|delegation_prepare\|delegation_bind\|execution_delegate\|dispatch_enqueue\|__supervise" cli/src mcp/src sdk/src apps/api/src src` → no matches except migrations/history.

## Acceptance

- The removed surfaces are gone; the daemon, `delegate*`, `brief_context` join, hooks and notices still pass their tests.
- No migration edited or deleted; no table dropped.
