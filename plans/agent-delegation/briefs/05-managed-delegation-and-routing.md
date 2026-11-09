# Phase 05 — Managed delegation, launch profiles, routing and route health

Report: `plans/agent-delegation/reports/05-managed-delegation-and-routing-report.md`
Decisions: D02, D08, D11, D13, D15 (contract shape), D16. Depends on Phase 04. Size: L.

## Objective

An orchestrator (any model) delegates with one call — `delegate({ task })` — and the system creates the Brief and child Execution, picks a healthy route, checks the environment without calling a model, launches through the daemon, and returns a T3-compatible status object. Quota hits suspend the route and are visible to everyone.

## Current state (reuse)

- Headless command builder: `cli/src/harnesses/command.ts` `buildDelegatedHarnessCommand(spec, prompt)` (model/effort/access flags from `HARNESS_LAUNCH_PROFILES`), `extractHarnessIdentity`, `injectWorkerPrompt`. Harness ids: `cli/src/harness.ts`.
- Preflight pieces: `cli/src/launch.ts` / moved into `cli/src/daemon/` in Phase 04 (`runLaunchPreflight`, `probeHarnessVersion`, `probeProjectsMcp`, `forwardCodexMcpEnv`).
- Telemetry for managed launches: `cli/src/launch.ts:961-1015` registers an observer, mints an observer credential and injects OTLP env (`cli/src/telemetry.ts`, `describeHarnessTelemetry`, `buildOtlpEnv`) — preserve this behaviour for managed launches (failures are warnings).
- Delegation tokens: `projects.issueDelegationToken(executionId, { ttlSeconds, capabilities, createdByExecutionId })` (see `launch.ts:939`).
- Routing policy: `Tenant.agentRoutingPolicy` JSON; schema `sdk/src/agent-configuration.ts` (`agentRoutingPolicySchema = { harnessOrder, modelsByHarness }`); MCP tools `agent_routing_get`, `agent_routing_config` (`mcp/src/delegation-tools.ts`); old resolver `cli/src/auto-routing.ts`.
- Orchestration status: `client.agentSessions.orchestrationStatus(org, id)` used by MCP `orchestration_status` (`mcp/src/agent-session-tools.ts:213+`).
- AI catalog: MCP `ai_catalog_models_list`, `ai_catalog_harness_get`; seed under `sdk/src/ai-catalog/seed/`.
- Daemon: `launch`, `events.next`, `cancel`, `children` (Phase 04 report has exact names).

## Required changes

### A. API

1. `POST /delivery/delegations` (delivery module; SDK `client.delivery.delegations.create`). Body:
   `{ parentExecutionId, task?, briefId?, title?, role?, runId?, issue?, scopePaths?, forbiddenPaths?, target?: { profile?, harness?, model?, effort? }, after?: string[], continuationNote?, clientRequestId? }`.
   - Caller must be the parent execution or a tenant user credential acting for it.
   - No `briefId` → create a Brief in `runId` (default: parent's Run; with `issue`, that Issue's open Run if one exists, else the parent's Run) with `title` (default: first 80 chars of task), `bodyMarkdown = task`, `objective` = first sentence, `scopePaths`, `forbiddenPaths`, `kind` from role, `authorExecutionId = parentExecutionId`, status ready.
   - Create the child Execution: `status: queued`, `role`, `parentExecutionId`, `briefId`, `runId` = Brief's Run, continuation fields per D08, `ExecutionLaunchProvenance` with requested harness/model/effort/profile, runtime binding `{ authority: projects, provider: 876-daemon, runtimeStatus: pending }`.
   - Idempotent: `sourceRef = delegation:<parentExecutionId>:<clientRequestId>` (existing unique `(tenantId, sourceRef)`); a repeat returns the existing child.
   - Response: the delegate result shape (plan §8.1) — implement one SDK mapper `toDelegationStatus(execution, binding, reports, pendingAccessRequests)` reused by status/list endpoints.
2. Delegation status: extend orchestration status (or add `GET /delivery/executions/:id/delegations`) to return children in the delegate result shape, newest first, optionally filtered by `taskId`.
3. Route health: model `AgentRouteHealth` (additive migration): `id`, `tenantId`, `scopeKey` (unique per tenant; `"<harnessKey>|<account or *>|<model or *>"`), `harnessKey`, `account?`, `model?`, `status` (`suspended|healthy`), `reason` (`quota|auth|invalid-model|startup`), `resetAt BigInt?`, `detail String?` (≤ 300, redacted), `observedAt`, `observedByExecutionId?`, `createdAt`, `updatedAt`. Endpoints: `POST /delivery/route-health` (upsert by scope), `GET /delivery/route-health?active=1` (suspended with `resetAt` in the future or null, plus routes restored in the last 24 h). SDK + MCP read tool `route_health_list` (agent/orchestrator profiles).
4. Routing policy: add `profilesByRole: Record<role, string[]>` (max 20 names each) to `agentRoutingPolicySchema`; `agent_routing_config` accepts it; `agent_routing_get` returns it.

### B. Launch profiles (CLI, host-local) — `cli/src/daemon/profiles.ts`

- File `~/.876/profiles.json` (0600): `{ "profiles": { "<name>": { "harness": HarnessId, "account"?: string, "model": string, "effort"?: string, "access"?: "standard"|"trusted", "env"?: Record<string,string>, "args"?: string[], "minMemoryMb"?: number, "authCheck"?: string[], "maxRuntimeMs"?: number } } }`. Validate with Zod; env values must not look like secrets (warn).
- `eight76 profiles list|add <name> --harness … --model … [--effort] [--account] [--env K=V…] [--access]|remove <name>|check [<name>]` (`check` = preflight without launching).
- Resolution for a delegation: explicit `target.profile` → that profile; `target.harness`(+model) → first local profile matching, else an ad-hoc profile from the target; no target → `profilesByRole[role]` order (fallback `profilesByRole.implementer`, then the old `harnessOrder`/`modelsByHarness`), skipping profiles that do not exist locally or whose route is suspended.

### C. Preflight (no model calls) — `cli/src/daemon/preflight.ts`

Typed results `{ ok, code?, message?, details? }` with codes: `harness-unavailable` (binary/version), `auth-required` (profile `authCheck` command exits non-zero), `invalid-model` (not in the harness model list — run the harness's free listing command from `HARNESS_LAUNCH_PROFILES[…].probes.readOnly` such as `models`/`--list-models` when one exists, cache `~/.876/cache/models-<harness>-<account>.json` 24 h; also check the AI catalog; when neither source exists, pass with a warning), `route-suspended` (with `resetAt` and suggested next profile), `workspace-missing` (cwd), `workspace-not-installed` (`package.json` present and no `node_modules`), `mcp-unavailable` (reuse `probeProjectsMcp`; for this repo it must not trigger any build), `access-unsupported` (e.g. agy auto mode without sandbox: map the existing warning to a typed result; decide per profile `access`).
`delegate` input `install: true` runs `pnpm install --frozen-lockfile` in cwd before launching (time-boxed 10 min) when the only failure is `workspace-not-installed`.

### D. Quota/reset parsing and route suspension — `cli/src/daemon/quota.ts`

- `parseQuotaReset(text, now): number | null` (epoch s). Cases (tests use these literal strings): `RESOURCE_EXHAUSTED (429): Individual quota reached for model … Resets in 160h28m` → now+160h28m; `try again in 3 hours`; `retry after 120 seconds`; `Retry-After: 120`; `resets at 2026-11-08T22:35:00Z`; `limit resets at 5:00 PM UTC`; none → null (caller uses now+60 min).
- On a managed exit classified as usage limit (or auth failure): POST route health `{ scope from profile: harness, account, model, status: suspended, reason, resetAt, detail }`. Observed processes: no route update (cause unknown).
- One automatic fallback: if the delegation had no explicit target and this was its first route failure, the daemon asks the API for a new attempt on the same Brief (`continuationNote: "fallback after <reason> on <profile>"`) and launches it on the next healthy profile. Never more than one automatic fallback per delegation; never for non-route failures.

### E. Daemon `launch` from a delegation

`cli/src/daemon/delegations.ts`: `startDelegation({ executionId })` → read execution + Brief + provenance → resolve profile → preflight (failures: runtime-update `startup_failed` with endReason mapped, notice comes in Phase 06) → issue delegation token (TTL = maxRuntime or 2 h, renewed by the daemon before expiry while the process lives, reusing the refresh idea in `launch.ts` `startDelegationRefresh`) → observer/OTLP telemetry (warnings only) → build command with `buildDelegatedHarnessCommand` + profile `args`/`env` → worker prompt (below) → daemon `launch` (Phase 04) with env `PROJECTS_EXECUTION_ID`, `PROJECTS_DELEGATION_TOKEN`, `PROJECTS_RUN_ID`, `PROJECTS_BRIEF_ID`, `PROJECTS_PARENT_SESSION=<parent execution id>`, `PROJECTS_ISSUE_ID` when known, `INIT_CWD`.
Worker prompt: the preamble in `plans/agent-delegation/guidance/runtime-text.md` §2, verbatim, followed by nothing else (the Brief is read through `brief_context`).

Agent-facing text for this phase (install verbatim): tool and parameter descriptions for `delegate`, `delegation_status`, `delegation_wait`, `delegation_cancel`, `route_health_list` (`guidance/tools.md`); result summaries and status lines (`guidance/runtime-text.md` §3–§4); error codes and messages marked Phase 05 (`guidance/errors.md`). The daemon's internal preflight codes map to those `projects/`-prefixed codes at the MCP and CLI boundary.

### F. MCP tools — `mcp/src/delegate-tools.ts` (profiles: agent, orchestrator, worker)

- `delegate` (input/output exactly plan §8.1; `mode: wait` waits like `delegation_wait`). Flow: `POST /delivery/delegations` → ensure daemon (`eight76 daemon start` via PATH with 3 s timeout, or the SDK `ensureDaemon` with `PROJECTS_CLI_ENTRY` if set) → daemon `launch`/`startDelegation` → return status. If the daemon is unreachable: return the status (`queued`) with `summary` containing a ready-to-run native command for the chosen profile with env `PROJECTS_BRIEF_ID=<id> PROJECTS_PARENT_SESSION=<caller execution id>` (observed path).
- `delegation_status({ taskId? })`, `delegation_wait({ taskId? , any?: boolean, timeoutMs? })` (daemon `events.next`, else API polling every 5 s; `waitTimedOut: true` on timeout, never cancels), `delegation_cancel({ taskId, reason? })` (daemon `cancel` when authority `projects`; for `observed`/`external` return an error explaining 876 does not own that process).
- Text output: the status lines in `guidance/runtime-text.md` §4; `delegate` summaries (launched, queued, daemon unreachable, fallback) in §3.
- CLI mirrors: `eight76 delegate --task <text>|--brief <id> [--role] [--profile|--harness --model --effort] [--cwd] [--scope <glob>…] [--forbid <glob>…] [--after <id>…] [--max-runtime <ms>] [--wait [--timeout <ms>]] [--install] [--json]`.

### G. Docs

`cli/README.md` (delegate, profiles), `docs/projects/mcp-agent-guide.md` (delegate tools; T3 field mapping table), a short "Routing and route health" section in `docs/architecture/` (new file `agent-routing.md`).

## Scope paths

`apps/api/prisma/schema/delivery.prisma` (+ new migration) or a new `routing.prisma` file, `apps/api/src/modules/delivery/**`, `apps/api/src/modules/agent-configuration/**` (routing policy), `apps/api/src/http/errors.ts`, `sdk/src/**` (delegation contracts, route health, routing schema, resources), `cli/src/daemon/{profiles,preflight,quota,delegations}.ts` (+ tests), `cli/src/daemon/*` (wiring), `cli/src/cli.ts`, `cli/src/harnesses/command.ts` (only if a harness flag is missing), `mcp/src/delegate-tools.ts` (new), `mcp/src/tool-policy.ts`, `mcp/src/server.ts` (registration), `mcp/src/delegation-tools.ts` (routing tool schema only), docs listed above.

Forbidden: removing old tools (Phase 08), notices (Phase 06), guidance text (Phase 07).

## Tests

- API (unit + delivery-db): delegation create (new Brief, existing Brief re-attempt with continuation, idempotent `clientRequestId`, cross-Run Brief), status mapper, route health upsert/list/expiry.
- CLI: profile file validation; resolution order with suspended routes; preflight codes with injected probes (including the no-`node_modules` case); `parseQuotaReset` fixtures; one-fallback rule; prompt preamble length and content; managed launch end-to-end with a fake harness script and mocked API (quota output → route suspended → fallback launched once).
- MCP: `delegate` happy path with mocked API/daemon; daemon-unreachable fallback returns a native command containing `PROJECTS_BRIEF_ID`; `delegation_wait` timeout sets `waitTimedOut`; `delegation_cancel` refuses non-owned processes.
- MCP typecheck; CLI typecheck (try once).

## Acceptance

- `delegate({ task: "…" })` with no other input creates a Brief and a child, launches on the first healthy profile, and returns `status: starting|running` with `taskId`.
- A fake worker printing the agy quota message suspends `agy|*|<model>` until the parsed reset and the next delegation without a target skips it.
- An invalid model id fails in preflight with the list of valid ids and no process is started.
