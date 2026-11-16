# Phase 3a report: cut over to the six tools and delete the old surface

Branch `feature/mcp-tool-surface`. Nothing committed, `mcp/dist` not built. 3a and 3b were done in one run, in that order; the tree is now green, so the "expected red" state below was observed once (before 3b) and is recorded here for the reviewer.

## What changed

- `mcp/src/server.ts`: no tee, no `initialProfile`, no `updateProfile`, no role callback, no `sendToolListChanged`. Wrapped registrations go to the registry only; the six gateway tools are the only tools on the server. The 60 s feature refresh stays and now only updates what dispatch and `describe` read. Instructions = `filterFeatureInstructions(MCP_INSTRUCTIONS, features)`.
- `mcp/src/operations/registrar.ts`: tee deleted (3b also changed the catalog lookup line, see the 3b report).
- `mcp/src/config.ts`: `profile` and `PROJECTS_MCP_PROFILE` parsing deleted; a stale env var is ignored silently (D02).
- `mcp/src/tool-profile.ts`: deleted.
- `mcp/src/tool-policy.ts`: `McpPolicyProfile`, `profiles`, `WORKER_PROFILES`, `MINIMAL_PROFILES`, `agentPolicyTools`, `workerPolicyTools`, `orchestratorPolicyExtras`, `minimalPolicyTools` and `withAgent` deleted. `access`, `capability`, `resource`, `unscoped` and the `read`/`workerWrite`/`workerWriteUnscoped`/`orchestratorWrite`/`orchestratorRead` helpers stay.
- `mcp/src/tool-output.ts`: unchanged (see Decisions).
- `mcp/src/doctor.ts`, `doctor.test.ts`: profile reporting replaced by a `tools` check, `tools: 6 (budget 8,000 chars; current N)`. `TOOL_SURFACE_BUDGET_CHARS`, `sizeOfTools` and `measureToolSurface` live in `doctor.ts`; the budget test uses the same `sizeOfTools`. Capability is `tracking-ready` with write scope, else `connected-read-only` (`connected-worker` removed).
- `mcp/src/agent-instructions.ts`, `sdk/src/guidance/agent-instructions.ts`: `instructionsForProfile` and `fallbackForProfile` deleted; `MCP_INSTRUCTIONS` re-exported.
- `scripts/agent-tools/876-projects-mcp`: comment lines and the profile export deleted.
- `mcp/src/__fixtures__/tool-surface.json` (copy of `guidance/tools.json`), `__fixtures__/legacy-operation-map.json` (229 entries; `cli:<command>` for operator actions).
- `mcp/src/tool-surface-budget.test.ts`: every D07 assertion (six tools equal to the fixture, 8,000-char budget with titles, no `outputSchema`/`$schema`, instructions <= 2,500, first line of every gateway result, `tools/list` identical after `projects_session start` with role orchestrator and after a feature change with no `notifications/tools/list_changed`, all 229 legacy names map to an operation or CLI command).
- `mcp/src/test-support/operations.ts`: `callOperation(registry, id, args, extra?)`, `buildTestServer(config, operator?)` returning `{ server, registry, client, close }`, plus `callOperatorHandler` and `listOperationTools` used by 3b.
- Outside Owns, needed for the verification greps and for the code to run (listed for review): `scripts/agent-tools/measure-mcp-surface.mjs` (`--profile` option removed), `scripts/agent-tools/README.md`, `mcp/README.md`, `mcp/.env.example` (profile text removed; the README now describes the six tools), `gateway/context.ts` (one line: `config.profile === 'orchestrator'`), `authorization.ts`, `tool-authorization.ts`, `agent-session-tools.ts` (consumers of `config.profile`; see 3b report).

## Decisions made

- `MCP_CHARTER` is kept. `sdk/src/guidance/seed.ts` (not in Owns) uses it as the body of the `projects-core` guide, and the text names legacy tools. Deleting it needs a guidance change; see Contradictions.
- `withConformingOutput` is kept unchanged. Nothing advertises `outputSchema` any more (the registrar drops it), but the wrapper still strips `structuredContent` to the schema each tool module declares, so API fields added later do not reach agents or break a completed write's result. Because it still reads `outputSchema`, 3b step 5 (remove dead output schemas) does not apply.
- The role callback is gone entirely, not just reduced to recording. `projects_session` already records the reported role (`getReportedSessionRole`), and authority never came from the callback. `registerAgentSessionTools` lost its `onRole` and `getFeatures` parameters; `session_start`/`session_update` no longer append role instructions to their text (they come from `projects_context`).
- Authority without a profile (D03): `effectiveAuthorityRole` is the principal's role, else `orchestrator` (the service key). That equals the old `agent`/`full` default with or without a principal. Explicit `worker`/`minimal`/`reader` profiles no longer exist (D02).
- `tool-authorization.ts` had two branches keyed by profile. I kept the live `full` behaviour for both: the terminal-execution check (`EXECUTION_TERMINAL`) and the writing-guidance warnings apply to every caller. The `agent`/`worker` branch (`agentTrackingResult`, the "No 876 session yet — call session_start" reminder) is deleted with `tracking-reminders.ts`: it named a legacy tool and the gateway text covers presence.
- Operation ids for the four `context` tools that shared two ids (`execution_context` was `context.assignment`, `work_context_get` was `context.handoff`) are now `context.execution` and `context.work`. The registry keys tools by registered name, and tools register under their id, so ids must be unique. The generator `scripts/agent-tools/inventory-to-catalog.mjs` carries the override; `inventory.csv` is unchanged.
- The `tools` doctor check turns `failed` when the count is not 6 or the size is over budget, but does not change `ready`.

## Checks

- `pnpm --dir mcp exec vitest run src/tool-surface-budget.test.ts src/gateway src/operations src/config.test.ts src/doctor.test.ts` → 14 files, 104 tests passed (run after fixing gateway/operations tests that called legacy tools through the client) → observed
- `node scripts/agent-tools/measure-mcp-surface.mjs --source --json` → `toolCount 6`, `definitionChars 5948` (name+description+inputSchema; the budget test's figure adds titles), `outputSchemaChars 0`, `instructionsChars 1625` → observed (final tree, source run, no build)
- `pnpm --dir mcp typecheck` at the end of 3a (before the test conversion) → errors only in test files, plus `agent-session-tools.ts` (`onRole`), all files 3b owns → observed
- `rg -n "PROJECTS_MCP_PROFILE|forToolProfile|AGENT_TOOLS|WORKER_TOOLS|ORCHESTRATOR_EXTRAS|MINIMAL_WORKER_TOOLS|sendToolListChanged|instructionsForProfile" mcp sdk scripts` → final tree: hits only `AGENT_TOOLS_DTS` (`scripts/agent-tools/build.mjs`, `scripts/agent-tools/README.md`) and `AGENT_TOOLS_BUILD_COMMAND` (`sdk/src/agent-tools/build-provenance.ts`), which are unrelated names → observed
- Full suite right after the 3a source cut (before any test conversion): `Test Files 29 failed | 66 passed (95)`, `Tests 72 failed | 734 passed` → observed. The red files, all for 3b: `src/agent-session-tools.test.ts`, `attribution-tools`, `code-tools`, `coordination-tools`, `decisions-tools`, `delegate-tools`, `docs-unit-tools`, `feature-policy`, `fleet`, `gateway/session`, `gateway/workflow`, `goal-tools`, `guidance-tools`, `handlers.releases`, `initiative-tools`, `mcp-serve`, `operations/registry`, `plan-import-tools`, `planning-tools`, `protocol`, `research-workflow-tools`, `review-tools`, `runtime-capabilities`, `server`, `tool-authorization`, `tool-policy`, `tool-snapshot`, `usage-tools`, `vocabulary-instructions` (`.test.ts`). `gateway/session`, `gateway/workflow`, `operations/registry` were fixed in 3a to make its verification green.
- Final tree: `pnpm --dir mcp test` → 95 files, 878 tests passed → observed (see the 3b report)

## TODO(guidance) list

None written by this phase.

## Contradictions found

1. Profile-only distinctions (brief step 3). These entries were visible only on the orchestrator or agent surface but use a capability a worker also holds. With profiles gone, capability is the only gate, so a worker credential can now call them (reads are harmless; the writes are resource-bound by their handlers). No capability invented:
   - Reads: `agent_routing.get`, `fleet.status`, `runtime_capabilities.get`, `goal.get`, `goal.list`, `workspace.get`, `project.list`, `project.get`, `context.project`, `issue.list`, `issue_dependency.list`, `plan.list`, `plan.get`, `plan_document.list`, `plan_document.get`, `plan.history`, `plan.export`, `plan_artifact.get`, `plan_artifact.resolve`, `plan_feedback.list`, `plan_phase.list`, `context.work`, `run.list`, `run.get`, `brief.list`, `brief.get`, `decision.get`, `decision_reference.list`, `decision_impact.get`, `issue_development_link.list`, `acceptance_criteria.list`, `acceptance_criteria.get`, `repository.list`, `repository.get`, `usage.summary`, `development_reconciliation_candidate.list`, `initiative.list`, `initiative.get`, `project_update.list`, `project_update.get_draft`, `project_resource.list`, `release.get_status`, `release.get`.
   - Writes with `execution.delegate` (worker-held, bound by the handlers to the caller's execution and run): `access_request.grant`, `brief.create`, `brief.update`, `run.workflow_apply`; and `session.start` (`session.start`).
2. `MCP_CHARTER` could not be deleted (see Decisions); it needs the guidance seed to change.
3. `inventory.csv` shares an id between two pairs of `context` tools (see Decisions). The registry throws on a duplicate registered name, so one id each had to change.
4. Agent-facing text that still names legacy tools and lives outside this branch's Owns: `sdk/src/guidance/seed.ts`, `sdk/src/guidance/cards.ts` (cards, the `projects-core` charter), the `fetchWith: 'guidance_get'` contract value (sdk guidance schema), the brief formatter text in `sdk` (`record_attachment_get`, `issue_brief`), the worker preamble in `cli/src/daemon/delegations.ts` ("First call the 876-projects tool brief_context", `execution_report_submit`, `session_end`), and the run-report warning in `apps/api/.../agent-session.service.ts`. The mcp tests that read those texts keep the legacy strings (`delegate-tools.test.ts`, `guidance-tools.test.ts`, `handlers.test.ts`, `vocabulary-instructions.test.ts`). This is Phase 4 work.
5. The shared rules say to establish presence first. This session has no `PROJECTS_CALLER_EXECUTION_ID`, so `execution_context` returns `auth/missing-caller-identity`; presence could not be verified from here and the parent session id given in the task was not started again.

## What is left

Nothing for 3a. 3b follows in the same tree.
