# Phase 08b report — Remove old delegation MCP tools and SDK methods

Status: complete
Worker: claude / Sonnet 5.5 / default
Started: 2026-11-09 03:00 UTC Ended: 2026-11-09 03:12 UTC

## Summary

The MCP server no longer registers the superseded delegation surface: `worker_delegate`, `delegation_prepare`, `delegation_bind`, `delegation_runtime_update`, `execution_delegate`, `dispatch_config`, `dispatch_enqueue`, `dispatch_list`, `dispatch_retry`, `dispatch_start`, `delegation_token_create`, `delegation_token_revoke` and `orchestration_status` are gone with their handlers, schemas, policy and feature entries and tests. `agent_routing_get`, `agent_routing_config`, `route_health_list`, `access_request`, `access_request_get`, `access_grant` and the `delegate*` tools remain. The SDK lost the dispatch queue client, the delegation prepare and claim-exchange methods, `agentSessions.orchestrationStatus`, the dispatch/prepare types and the unused `requestPublic`. MCP compiles again. The two items handed over from 08a are done: Codex workers launched by the daemon get their `PROJECTS_*` variables forwarded to the Projects MCP server, and `MCP_UPDATE_INSTRUCTION` now says to run `pnpm --dir <repo> agent-tools:build`.

## Changes

| Path | Change |
| ---- | ------ |
| `mcp/src/delegation-tools.ts` | Reduced to `agent_routing_get`, `agent_routing_config`, `route_health_list`; removed 9 dispatch/delegation tools and their imports of `@876/agent-runtime`. |
| `mcp/src/delegation-tools.test.ts` | Deleted (only tested `worker_delegate`). |
| `mcp/src/tool-definitions.ts`, `handlers.ts`, `schemas.ts` | Removed `execution_delegate`, `delegation_token_create`, `delegation_token_revoke` registrations, `handleExecutionDelegate/handleDelegationTokenCreate/handleDelegationTokenRevoke`, `executionDelegateSchema`, `delegationToken{Create,Revoke}{,Output}Schema`, unused imports. |
| `mcp/src/authorization.ts` | Removed `notOwnParentError` (only `execution_delegate` used it). |
| `mcp/src/agent-session-tools.ts` | Removed `orchestration_status` (schema, description, handler, queue summary). |
| `mcp/src/tool-policy.ts`, `feature-policy.ts`, `notice-appender.ts` | Removed policy/feature/notice-force entries for removed tools. |
| `mcp/src/server.test.ts`, `tool-policy.test.ts`, `agent-session-tools.test.ts`, `notice-appender.test.ts`, `handlers.delivery.test.ts`, `handlers.scoped-auth.test.ts` | Removed tests for removed tools; tool counts updated (server 208 to 195, agent surface 53 to 52, minimal worker set 25 to 24). |
| `mcp/src/doctor.test.ts` | Stale-build assertion now expects `agent-tools:build` instead of `876-projects-mcp`. |
| `sdk/src/resources/delivery.ts` | Removed `delivery.delegation.prepare`, `delegation.exchangeClaim`, and the whole `delivery.dispatch` client (supervisor, enqueue, list, retry, config, claim, heartbeat, finish). |
| `sdk/src/types.ts`, `contracts.ts`, `index.ts` | Removed `PrepareDelegationInput`, `dispatchProfileSchema`, `dispatchSpecSchema`, `dispatchItemSchema`, `dispatchAttemptSchema` and the `DispatchItem/Attempt/Profile/Spec` types and exports. |
| `sdk/src/request.ts` | Removed `requestPublic` (only `exchangeClaim` used it) and folded `requestInternal` into `request`. |
| `sdk/src/resources/agent-sessions.ts` (+ test) | Removed `orchestrationStatus` and its test. |
| `sdk/src/client-compat.ts` (+ test) | `MCP_UPDATE_INSTRUCTION` is now: "Rebuild the agent tools from a clean origin/main checkout with `pnpm --dir <repo> agent-tools:build`, then restart the harness. Do not point PROJECTS_MCP_DIR at a feature branch." |
| `cli/src/harnesses/command.ts` (+ test) | Added `forwardCodexMcpEnv(command, names)` (recovered from the removed `launch.ts`), with tests. |
| `cli/src/daemon/delegations.ts` | Builds the injected variables as one `injection` object; the launched command is `forwardCodexMcpEnv(command, Object.keys(injection))`. |
| `cli/src/daemon/delegations.test.ts` | The fake harness records argv and env to `launch.json`; new test "forwards the worker credentials to the Codex MCP server". |

## Contracts added or changed

- MCP tools removed (13): `worker_delegate`, `delegation_prepare`, `delegation_bind`, `delegation_runtime_update`, `execution_delegate`, `dispatch_config`, `dispatch_enqueue`, `dispatch_list`, `dispatch_retry`, `dispatch_start`, `delegation_token_create`, `delegation_token_revoke`, `orchestration_status`. Full surface: 208 to 195 tools.
- SDK removed: `client.delivery.delegation.prepare`, `.exchangeClaim`, `client.delivery.dispatch.*`, `client.agentSessions.orchestrationStatus`, exported types `DispatchItem`, `DispatchAttempt`, `DispatchProfile`, `DispatchSpec`, `PrepareDelegationInput`.
- SDK kept: `delegation.issue/verify/revoke/refresh/bind/runtimeUpdate/requestAccess/getAccessRequest/decideAccessRequest`, `delegations.*`, `routeHealth.*`, executions create/update, reports.
- Daemon-launched Codex command is now `codex -c mcp_servers.876-projects.env_vars=[...] exec ...`; the list holds `PROJECTS_EXECUTION_ID`, `PROJECTS_DELEGATION_TOKEN`, `PROJECTS_RUN_ID`, `PROJECTS_BRIEF_ID`, `PROJECTS_ISSUE_ID` (when set), `INIT_CWD` and the observer/OTLP variables when telemetry is registered (same set the old launcher forwarded).
- Wording of the stale-build message changed (see `MCP_UPDATE_INSTRUCTION`).

## Decisions taken during implementation

- Kept `delegation.bind` and `delegation.runtimeUpdate` in the SDK: the brief lists runtime-binding/update as kept, and `runtimeUpdate` is still called by `cli/src/integration/hook-client.ts`, `cli/src/daemon/delegations.ts` and `mcp/src/handlers.ts`; `bind` is covered by `sdk/src/resources/delivery-reports.test.ts`.
- Removed `agentSessions.orchestrationStatus` from the SDK although the brief says to keep the API endpoint "if `delegation_status` uses it": `delegation_status` reads `delivery.delegations.list`, not the orchestration-status endpoint, so the endpoint now has no caller. The API route (`apps/api/src/modules/agent-sessions`, `delivery.worker-authorization.ts`) is left for the API chunk.
- `requestPublic` and the `authenticated` flag in `request.ts` were removed with the claim exchange (no other caller).
- Placed `forwardCodexMcpEnv` in `cli/src/harnesses/command.ts` beside `buildDelegatedHarnessCommand`. The old `--json` splice for supervised Codex was not recovered (it belonged to the removed supervisor).
- `MCP_UPDATE_INSTRUCTION` keeps the generic `<repo>` placeholder because the SDK cannot locate the checkout; the CLI builds the concrete path via `agentToolsBuildCommand()`.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | exit 0, no output | observed |
| `cd cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | exit 0, no output | observed |
| `pnpm --filter @876/projects-mcp test` (full, first run) | 3 failures: tool counts in `tool-policy.test.ts`, `agent-session-tools.test.ts`, and `doctor.test.ts` stale-build text; fixed | observed |
| `pnpm --filter @876/projects-mcp test` (full, second run) | 70 files passed, 1 failed (`doctor.test.ts`, fixed afterwards) | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/doctor.test.ts src/tool-policy.test.ts src/agent-session-tools.test.ts` | all pass (12 + 37 tests) | observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/harnesses/command.test.ts src/daemon/delegations.test.ts` | 2 files, 104 tests passed | observed |
| `pnpm --filter @876/projects exec vitest run src/client-compat.test.ts src/resources/agent-sessions.test.ts src/resources/delivery-reports.test.ts src/request.test.ts` | 4 files, 34 tests passed | observed |
| `pnpm --filter @876/projects exec vitest run src/resources src/boundaries.test.ts src/contracts` | 64 of 65 files passed; `src/resources/agent-routing.test.ts` fails (`updateRouting` response now includes `profilesByRole: {}`); the file and `agent-configuration.ts` are not touched by this chunk | observed (pre-existing failure from an earlier phase) |
| `pnpm exec eslint <changed ts files in mcp, cli, sdk>` | no findings | observed |
| `pnpm exec prettier --write <changed files>` | applied (see Out-of-scope edits for a mistake corrected) | observed |
| `grep` of removed tool names in `mcp/src sdk/src` | only negative assertions in `vocabulary-instructions.test.ts` (`not.toContain('eight76 agent run')`) and an unrelated fixture in `sdk/src/runtime/__fixtures__/opencode/native-store.json` | observed |
| SDK / API / web typecheck | types not checked on this host; changes re-read for unused imports (eslint clean) | not run |

## Out-of-scope edits

- I briefly ran Prettier on `mcp/src/*.ts` and reformatted 12 files I had not edited; I restored each from `HEAD` (`git show HEAD:<file>`), so none carries a diff. `mcp/src/delegation-tools.test.ts` was briefly staged as deleted by my `git rm --cached`; I unstaged it, so the deletion shows as an unstaged working-tree change.
- `sdk/src/client-compat.test.ts` carries Prettier whitespace changes in lines I did not edit (formatting only).

## Not done / remaining work

- API: `GET /delivery/agent-sessions/:sessionId/orchestration-status` (`apps/api/src/modules/agent-sessions/agent-session.{routes,controller,service}.ts`, `delivery.worker-authorization.ts`) and the dispatch, delegation-prepare and delegation-claims endpoints now have no SDK or MCP caller; remove them in the API chunk.
- Docs and guidance that still name removed tools: `docs/projects/mcp-agent-guide.md`, `docs/architecture/agent-delegation.md`, `sdk/src/guidance/seed.ts`, `.agents/skills/delegation/*` (docs chunk).
- `sdk/src/resources/agent-routing.test.ts` fails on `profilesByRole: {}` (pre-existing; owner: phase 05 routing work).
- `mcp/src/doctor.ts` and `mcp/src/format.ts` still read the SDK constant; no further change needed, they now show the build command.

## Notes for later phases

- `forwardCodexMcpEnv` is exported from `cli/src/harnesses/command.ts`; the daemon test inspects `launch.json` written by the fake harness in `cli/src/daemon/delegations.test.ts`.
- MCP tool counts now: full surface 195, agent surface 52, minimal worker set 24.

## Orchestrator review

Verdict: **accepted** (2026-11-09; implemented by a Sonnet subagent).
