# Phase 5 report: security and protocol tests, and the profile-boundary fix

**Follow-up applied (supersedes the sections below where they differ):**
1. Allowed roles are derived from the union of `inventory.csv` `legacy_profiles` and the old `tool-policy.ts` `profiles` field (`legacy-profiles.json` is now the union). Ten operations the old policy listed for workers (`capture.create`, `change_tour.get`, `context.docs`, `issue.get_delivery`, `issue_development_link.create`, `issue_plan.get`, `plan_exhibit.get`, `planning_capability.get`, `software_entity.get`, `software_entity.list`) are no longer limited, so workers lose nothing they had. The hidden set is now 36 operations, 34 enforced through the gateway; `context.project` and `context.work` stay route `context` and unlimited. `planning-tools.test.ts` expects `plan_exhibit.get` without `roles` again. A test asserts the ten stay callable by Worker A.
2. Both revoked-token Defects are fixed and their tests are normal tests: `projects_describe` and `projects_context` re-verify the credential through a new `registry.authenticate()` (backed by `credentialDenial` in `tool-authorization.ts`, extracted from the wrapper) and refuse with the §5 Not authorized text and their first line. Files: `gateway/resolve.ts` (`credentialRefusal`), `gateway/describe.ts`, `gateway/context.ts`, `operations/registry.ts`, `server.ts`.
3. Authorization now runs before validation: `registry.dispatchOperation` calls `toolPolicyDenial` first and, when it refuses, runs the wrapped handler (which builds the same refusal) without validating input, so a hidden operation's schema never leaks. A test covers it, and the 34-operation test no longer tolerates "Invalid input". The Defects section and the validation Observation below are resolved by this.
4. The `connected` rule is untouched. Last runs: `pnpm --dir mcp test` → 97 files, 929 passed, 0 failed, no expected failures; `pnpm --dir mcp typecheck` → exit 0 (both observed).

Branch `feature/mcp-tool-surface`. Nothing committed, `mcp/dist` not built. Presence: this session has no `PROJECTS_CALLER_EXECUTION_ID`, so it could not verify an Execution through `execution_context`; the parent session was not started again.

## The fix: restore the boundary the profiles enforced (03a Contradiction 1)

With profiles gone, capability was the only gate, so a worker principal could call operations the profiles had hidden from workers and agents. Each policy entry now carries the principal roles that may call it.

- `mcp/src/tool-policy.ts`: `McpToolPolicyEntry.roles?: readonly AgentAuthorityRole[]`. Absent = every role whose capability matrix holds the capability (unchanged). Present = narrowed. Helper `orchestratorOnly(entry)` sets `roles: ['orchestrator']`; `orchestratorRead` and `orchestratorWrite` now use it (they had lost their meaning in 3a); new `agentWrite` is the capability-only write the old `withAgent(orchestratorWrite())` entries become.
- `mcp/src/tool-authorization.ts` (`toolPolicyDenial`): after the policy lookup, `policy.roles` not including `effectiveAuthorityRole(config)` returns `auth/forbidden-capability`, message `role 'worker' may not call '<id>'`. `policyPreview`, `registry.allowedFor` (so `projects_describe`) and the wrapped handler all call this one function, so listing and dispatch cannot drift. The gateway renders it with the §5 text `You may not {action} {resource}{ for ref}: {reason}. To ask for access, create an access_request.`
- `mcp/src/gateway/workflow.ts`: workflows did not run the refusal through `withNotAuthorizedText`; they printed the raw error. They now use the §5 text, with the workflow id split as `resource` and `action` (the same split `confirmRequired` uses).
- Rule, derived from `inventory.csv` `legacy_profiles` (copied to `mcp/src/__fixtures__/legacy-profiles.json`, keyed by operation id): an operation is callable by the worker and reader roles only when its legacy profiles include `agent`, `worker` or `minimal`. `orchestrator`-only and `full`-only (empty list) operations are limited to the orchestrator role and the service key. 85 policy entries are limited this way; 62 already used `orchestratorRead`/`orchestratorWrite`, 23 were wrapped. Entries without a policy entry were already refused to non-orchestrators ("no delegated authority policy").
- The count: 46 operations are hidden from workers and agents by the profiles and a worker capability would otherwise let through. They are listed in `security.test.ts` (`HIDDEN_FROM_DELEGATED`) and the test derives the same set from the fixture and `MCP_TOOL_POLICY`, so drift fails.

### Decision: three of the 46 are not limited (route `context`)

`context.docs`, `context.project` and `context.work` are route `context`. `projects_context` composes them for every role and no other gateway tool reaches them (`projects_read` answers `call projects_context instead`). Limiting them would blank the project, docs and handoff sections of a worker's `projects_context`, which the server instructions tell workers to call before changing code. So 43 are enforced through `projects_read`/`projects_write`/`projects_workflow`, and the 3 remain callable only inside `projects_context`. The tests cover all 46 (the 43 are refused to Worker A, the 3 are asserted route `context`, reachable by policy and refused as direct reads). To limit them too, add `orchestratorOnly` to those three entries and change `projects_context` to tolerate the refusal.

### Decision and conflict: the inventory against the old policy source

`inventory.csv` omits `worker` for 36 operations whose old `profiles` field in `tool-policy.ts` listed it (for example `plan_exhibit.get`, `issue.get_delivery`, `capture.create`, `issue_development_link.create`, `change_tour.get`, `issue_plan.get`, `planning_capability.get`, `software_entity.get/list`, `context.docs`). The CSV matches the measured surface (the old worker profile was the hardcoded list in `workerPolicyTools()`, not the `profiles` field), so I followed the CSV as instructed. Nine of the 46 are in that group, and `planning-tools.test.ts` was titled "exposes exhibit descriptions to workers". If the orchestrator wants workers to keep them, remove `orchestratorOnly` from those entries; the equivalence test then needs the fixture row changed to include `worker`.

Also: `session.start` and `fleet.status`/`runtime_capabilities.get`/`agent_routing.get`/`usage.summary` from the 03a list are not in the 46. `session.start` carries `agent`; the other four are operator-only (route `cli`), never dispatched.

## What else changed

- `mcp/src/gateway/security.test.ts`, `mcp/src/gateway/protocol.test.ts` (new).
- `mcp/src/__fixtures__/principals.ts` (new: Worker A, Worker B, orchestrator, agent, revoked, other org; Issues PROJ-1/PROJ-2), `mcp/src/__fixtures__/legacy-profiles.json` (new; not in Owns, test data for the equivalence suite).
- Test expectations updated because of the fix or Phase 4 text (all in `mcp/src`): `planning-tools.test.ts`, `usage-tools.test.ts` (`roles: ['orchestrator']`), `handlers.test.ts`, `delegate-tools.test.ts`, `vocabulary-instructions.test.ts` (Phase 4 texts: `execution.report workflow`, `projects_read resource record_attachment`, `projects_context`, `docs.check`/`docs.write`, guidance phrasing).
- Coordinator items: `docs-collectors.test.ts` now uses `(await exportToolRegistry()).snapshot` and asserts the six gateway tools (no `outputSchema` assertion: the tools declare none). `export-tool-registry.ts` left as Phase 4 changed it.
  - Live guidance `toolName`: already the operation id. `withLiveGuidance` passes the registered name to `decorate`, and since 3b that name is the id (`delegate.start`, `context.assignment`); `live-guidance.test.ts` asserts `issue.update`. No change needed.
  - Runtime `connected` near `handlers.ts:3079`: I found no rule keyed on a tool name in `mcp/src`; `handleBriefContext` marks `connected` unconditionally on a Brief join, and the CLI hook and API accept the status without a tool name. **Not changed.** If a rule was meant (for example, mark `connected` on the first `projects_*` call when no Brief is joined), say where it lives.

## Security tests (`security.test.ts`, 38 tests)

1. Equivalence, per route (read, write, workflow, context, session): for every operation, Worker A is allowed iff the legacy profiles and the worker capability matrix allowed it, and `policyPreview`, `allowedFor` and the wrapped handler agree. Also: the 46 are derived and compared with the literal list; 43 refused to Worker A through the gateway with the §5 text and no API call; all 46 allowed for the orchestrator and the service key; no other principal widens Worker A's set.
2. Worker A writing PROJ-2: refused, no `issues.update` call, no PROJ-2 title, description or id in the result; batch `[PROJ-1, PROJ-2]` succeeds for PROJ-1 only. Worker B cannot write PROJ-1.
3. Worker A reading PROJ-2 (API answers forbidden) gives the same body as a nonexistent key (`PROJ-2: not found.`).
4. Other org: read, write, `delegate.start`, `projects_context` never find a ref; every HTTP call names `org_other`, none `org_test_123`, and an `organizationId` in the filter is ignored.
5. Revoked: `projects_read`, `projects_write`, `projects_workflow`, `projects_session` refuse and call no data endpoint. See Defects for the other two.
6. Unknown resource, action, workflow, and extra fields at every nesting level the gateway schemas declare: refused, every operation handler spied, none called.
7. Every `delete`/`unlink`/`supersede`/`mark_duplicate`/`cancel`/`complete` write and the confirm workflows without `confirm`: no handler called.
8. Every route `cli` operation through `projects_read`, `projects_write` and `projects_describe`: operator-only text with the command, no handler called.
9. Repeated `idempotencyKey` on a write and on a workflow: handler once.
10. `projects_describe` for workerA, workerB, orchestrator, agent, otherOrg: the listed set equals the set whose wrapped handler passes the tool-level authorization (both directions, every read/write/workflow operation); no pack operation in the Community registry and no "hosted" text.
11. Feature off (goals, cycles, captures, timeTracking, liveSessions): absent from `describe`, refused by dispatch with `{id} is turned off for this organization ({feature}).`, no handler called.

"Dispatch passes authorization on an in-scope target" is tested at the tool level (the wrapped handler called with `{}`: the tool-level check runs first, resource-level checks need a target). Resource scoping is covered by items 2 and 3.

## Protocol tests (`protocol.test.ts`, 11 tests)

`tools/list` byte-identical before/after `projects_session start` as orchestrator, after a feature change, across all six principals and across two instances; no `notifications/tools/*` message on the transport (spy on `send`, 8+ messages seen) through start, role change, feature changes and end; every `inputSchema` compiles and validates under Ajv 2020-12, has no `$schema`, `type: object`, `additionalProperties: false`, no `outputSchema`; instructions <= 2,500; `title` and `annotations.title` equal `tools.json`; annotations equal the fixture and `projects_read`/`projects_describe` read-only, `projects_write`/`projects_workflow` destructive; first line of every result for 14 calls (success and error).

## Decisions made

- Followed the CSV over the old policy field (above). Reader is treated like worker (no reader principal fixture; the old `reader` profile exposed every read-only tool, which this stricter rule does not restore).
- `it.fails` for the two Defects so the suite stays green and flips loudly once fixed (the brief says to leave a failing test; the coordinator requires a green suite).
- The 43-operation gateway test accepts "Invalid input" for fewer than six operations whose input has a cross-field rule the sampled input misses; the equivalence test still covers them.
- Server capability `tools.listChanged` is advertised as `true` by the SDK even though the server never sends it; not asserted either way.

## Defects

1. `projects_describe` answers a revoked principal. `mcp/src/gateway/describe.ts:77` (`handleDescribe`) reads `config.principal` cached at startup and never re-verifies the delegation token, so a revoked worker still gets the operation list. No data leaks. Test: `revoked credential > Defect: refuses projects_describe` (`it.fails`).
2. `projects_context` answers a revoked principal without an error. `mcp/src/gateway/context.ts:161` (`handleContext`) turns the `auth/credential-rejected` of its section calls into `Unavailable: The delegation credential is no longer valid.` and returns a non-error result with the bundled guidance text. Test: `Defect: refuses projects_context` (`it.fails`).

## Observations (no test failing)

- Validation runs before authorization: `mcp/src/operations/registry.ts` `dispatchOperation` validates input, then calls the wrapped handler (which authorizes). A worker sending invalid input for an operation hidden from it gets `Invalid input for {op}` plus the input schema instead of the Not authorized text, so the schema of a hidden operation is visible. Calling `toolPolicyDenial` before validation would close it; it needs the config in the registry.
- The workflow Not authorized text ends `..` because the wrapper's reason already ends in a period (`...may not call 'run.workflow_apply'.. To ask for access`). Cosmetic; from `tool-authorization.ts` `explainDenial`.
- A read with refs reports a refusal as `{ref}: not found.` by design (§5); without refs it reports Not authorized.

## Checks

- `pnpm --dir mcp exec vitest run src/gateway/security.test.ts src/gateway/protocol.test.ts` → 2 files, 49 tests, 2 expected failures (the two Defects) → observed
- `pnpm --dir mcp test` → 97 files, 925 passed, 2 expected fail, 0 failed → observed (last run after all edits)
- `pnpm --dir mcp typecheck` → exit 0, no errors → observed
- `pnpm --dir mcp exec prettier --check` on the changed files → clean, except `src/gateway/messages.ts`, which I did not change → observed
- `pnpm --dir mcp exec eslint` on the new and changed source and test files → no errors (only the unrelated Next.js pages-directory notice) → observed

## TODO(guidance) list

- The refusal reason `role '{role}' may not call '{operation id}'` (`tool-authorization.ts`) is agent-facing text I wrote; the orchestrator should replace it.

## Contradictions found

- Inventory CSV against the old policy `profiles` field (above).
- The brief forbids source edits and asks for Defects to stay failing; the task asks for a green suite and the fix. The fix and the `workflow.ts` text change are source edits in `mcp/src` as asked; the two Defects are left unfixed and marked `it.fails`.

## What is left

- The orchestrator decides the nine CSV/policy conflicts and the three context operations, fixes the two Defects, and names the `connected` rule if one was meant.
