# Phase 1 report: operation registry

Brief `impbrf_3718b1810ce04b0fb963f9102f9d6286` (PROJ-243 run 1), attempt 2. Branch `feature/mcp-tool-surface`. Nothing committed, `mcp/dist` not built.

## Outcome

Complete. Every tool the MCP registers is captured as an `Operation` (route, effect, fully wrapped handler) in a registry that can list, describe, preview authority and dispatch it. `tools/list` is unchanged for every profile (worker still 22, full still 229). The full MCP suite passes unchanged.

## Work performed

Attempt 1 left `catalog.ts`, `types.ts`, the generator and the `policyPreview` extraction. I reviewed them with `git diff`:

- `tool-authorization.ts`: `toolPolicyDenial` is equivalent to the old inline check (no policy and not orchestrator is denied; `access_request*` with a principal is exempt; otherwise `requireToolCapability`). The wrapped handler calls it, then keeps the delegated-credential error enrichment. Kept. Only the `authorizeReleaseTool(...)` call was reflowed by prettier.
- `types.ts`, the generator: kept.
- `catalog.ts` was stale. The generator singularized `ai_catalog_harnesses_list` to `ai_catalog_harnesse.list`. Regenerated, now `ai_catalog_harness.list`, and `--check` passes.

I wrote `registrar.ts`, `registry.ts`, `index.ts`, `registry.test.ts` and the `server.ts` wiring.

## Changes

- `mcp/src/operations/catalog.ts` (generated, 229 entries; one id corrected by regenerating)
- `mcp/src/operations/types.ts`
- `mcp/src/operations/registrar.ts` (new): `createOperationRegistrar`, `deriveOperationId`, `refParamFor`
- `mcp/src/operations/registry.ts` (new): `createOperationRegistry`, `compactInputSchema`
- `mcp/src/operations/index.ts` (new)
- `mcp/src/operations/registry.test.ts` (new, 11 tests)
- `mcp/src/server.ts`: `buildProjectsMcpServerWithRegistry` returns `{ server, registry }`; `buildProjectsMcpServer` still returns the server
- `mcp/src/tool-authorization.ts`: `toolPolicyDenial` and `policyPreview`
- `scripts/agent-tools/inventory-to-catalog.mjs` (new, with `--check`)
- `feature-policy.ts`: no change needed, `toolFeatureEnabled` and `TOOL_FEATURES` were already exported.

## How it works now

Start at `mcp/src/server.ts`, `buildProjectsMcpServerWithRegistry`. The wrapper chain is the same, with the registrar inside the forgiving wrapper:
`withNoticeAppender(withLiveGuidance(withCardDelivery(withToolAuthorization(withForgivingInput(withConformingOutput(registrar{tee: forToolProfile(server)}))))))`.

1. A tool module calls `registerTool(name, definition, handler)` on the outermost wrapper. Each wrapper wraps the handler and passes it on.
2. `registrar.ts` receives the fully wrapped handler. It looks `name` up in `OPERATION_CATALOG` and builds an `Operation`. Tools not in the catalog (hosted packs) get an id derived from the name, route and effect from annotations, `pack: 'hosted'`, and one stderr line. It sets `refParam` from `refParamFor`. It adds the operation to the registry, then forwards the same call to the tee, `forToolProfile(server)`, so legacy tools and profile filtering are unchanged.
3. `registry.dispatch(id, args, extra)` (`registry.ts`) runs these steps in order:
   - rejects an unknown id;
   - refuses route `cli` with the operator-only text;
   - checks the feature flag through `toolFeatureEnabled`;
   - validates `args` with the operation's lenient schema `~standard.validate`, which gives the same coercion a direct call gets. On failure it returns the invalid-input text, with the compact JSON schema on the first failure per operation only;
   - calls the wrapped handler with the parsed value, so authorization, card delivery, live guidance and notices all run.
4. `registry.allowedFor(config, features)` filters by feature and `policyPreview(name, config)`, which uses the same `toolPolicyDenial` as the wrapped handler.

## Contracts added or changed

`Operation`, `OperationHandler`, `OperationRegistry`, `OperationRegistryOptions`, `CatalogEntry`, `OPERATION_CATALOG`, `createOperationRegistrar`, `createOperationRegistry`, `compactInputSchema`, `deriveOperationId`, `refParamFor`, `policyPreview`, `toolPolicyDenial`, `buildProjectsMcpServerWithRegistry`.

## Decisions taken and deviations

1. **`withConformingOutput` moved outside the registrar.** The brief replaces the inner `forToolProfile(withConformingOutput(server))`, which would leave captured handlers without output conformance. I put `withConformingOutput(registrar{tee: forToolProfile(server)})`. Both the tee and the captured handler now get it once, and the legacy handler is identical to today's.
2. **Dispatch validates through `inputSchema['~standard'].validate`, not `safeParse`.** The registered schema is the lenient clone, which only overrides `~standard`, so `safeParse` would skip the input forgiveness a direct call gets. A deferred-error marker (`deferredInputError`) becomes the invalid-input text. The issues text is the lenient adapter's own one-line message, not "one per line", because the adapter produces it.
3. **Shared `context` ids.** `context.assignment` and `context.handoff` each have two legacy tools. The registry keeps both operations (`list()` has 229 entries), `get(id)` returns the first, and `byRegisteredName` reaches the other. Phase 2b decides how `projects_context` picks between them.
4. **Workflow `action`** is the whole id (`docs.check`), and `resource` is `workflow`, so `byResource('workflow')` lists the 27 workflows without losing their names.
5. **Pack id** is the constant `hosted`: the registrar cannot see which pack registered a tool (`extensions/register.ts` is not in Owns). The Community manifest has no packs, so this is not exercised.
6. **Feature flags in dispatch** come from `createOperationRegistry({ features })`. `server.ts` passes the live `() => features`.
7. **`refParam`** follows the brief's rule exactly (required string property), reading required-ness from the JSON schema of the input. Operations whose schema has aliases all optional (`issue.get`, `issue.update`) get none.
8. **cli id derivation** lives in the generator for cataloged tools and in `deriveOperationId` for packs. Both use the same singularization.

## Verification

| Command                                                                             | Result                                                                                                                                                                                                                                                                                                                                  | Status                                                                             |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `node scripts/agent-tools/inventory-to-catalog.mjs --check`                         | exit 0, catalog fresh                                                                                                                                                                                                                                                                                                                   | observed                                                                           |
| `pnpm --dir mcp exec vitest run src/operations`                                     | 1 file, 11 tests passed                                                                                                                                                                                                                                                                                                                 | observed                                                                           |
| `pnpm --dir mcp test`                                                               | 84 files, 826 tests passed                                                                                                                                                                                                                                                                                                              | observed                                                                           |
| `pnpm --dir mcp typecheck`                                                          | exit 2: 3 errors in `src/format.test.ts` (586) and `src/handlers.delivery.test.ts` (326, 1614), about verification `subjectType/subjectId` and `docsTier1Gate` contract types. Neither file is modified in this tree, and none of the errors are in files I changed. No error in `operations/`, `server.ts` or `tool-authorization.ts`. | observed; I did not verify against a clean checkout, so "pre-existing" is inferred |
| `node scripts/agent-tools/measure-mcp-surface.mjs --source --profile full`          | 229 tools                                                                                                                                                                                                                                                                                                                               | observed                                                                           |
| `node scripts/agent-tools/measure-mcp-surface.mjs --source --profile worker`        | 22 tools                                                                                                                                                                                                                                                                                                                                | observed                                                                           |
| `pnpm --dir mcp exec eslint src/operations src/server.ts src/tool-authorization.ts` | 0 errors, 0 warnings (after fixing an unused variable)                                                                                                                                                                                                                                                                                  | observed                                                                           |
| `prettier --check` on the files I changed                                           | clean                                                                                                                                                                                                                                                                                                                                   | observed                                                                           |
| `pnpm --dir mcp build`, `agent-tools:build`                                         | not run, forbidden                                                                                                                                                                                                                                                                                                                      | not-run                                                                            |
| docs_check / docs_write                                                             | not run; the brief gives no docs step                                                                                                                                                                                                                                                                                                   | not-run                                                                            |

Tests in `registry.test.ts`:

- Under the worker profile, `tools/list` has 22 tools and the registry holds 229.
- The catalog keys, registered names and `legacy-tools.json` match exactly.
- `dispatch('issue.get')` returns the same content as `issue_get`, after one warm-up call on the connection.
- A worker-forbidden `issue.update` returns the same authorization error text as a direct `issue_update`, and the API is not called.
- The schema appears on the first invalid input and not the second.
- A route `cli` op is refused with the operator-only text.
- An unknown id is rejected, and a disabled feature is refused with the feature-off text.
- `allowedFor` applies feature and authority filters.
- Duplicate ids throw except for route `context`.
- `deriveOperationId` and `refParamFor` behave as specified.

## Confirm first results

- The wrapper order matched the brief.
- Each wrapper intercepts only `registerTool` and wraps the handler.
- Hosted packs register through the wrapped `server` (`registerExtensionToolPacks(server, …)` inside `registerProjectTools`), not the raw one.
- `inputSchema` is a Zod object or raw shape. `withForgivingInput` turns raw shapes into `z.object`, then replaces the schema with a `lenientSchema` clone (a `ZodObject` whose `~standard.validate` normalizes input). The SDK's own `normalizeRawShapeSchema` wraps raw shapes with `z.object`. Tools with no `inputSchema` get their handler called as `handler(ctx)`, so the registrar calls `handler(extra)` for them.

## `.get` / `.update` / `.delete` operations with no `refParam` (47 of 73)

`acceptance_criteria.{delete,get,update}` (field `criterion`), `access_request.get` (`requestId`), `agent_routing.get`, `ai_catalog_harness.get` (`harness`), `ai_catalog_model.get` (`model`), `ai_catalog_runtime_options.get`, `change_tour.get`, `code_attribution.get`, `code_pull_request.get`, `custom_record.get` (`record`), `decision_impact.get` (`decision`), `decision_reference.update` (`decision`), `delegation.get` (`taskId`), `development_policy.{get,update}` (`project`), `execution_report.get` (`report`), `execution_rollup.get` (`executionId`), `execution_timeline.get` (`executionId`), `github_issue.{get,update}`, `issue.get`, `issue.update` (aliases all optional), `issue_plan.{get,update}` (same), `plan_artifact.get`, `plan_document.get` (`plan`), `plan_exhibit.get`, `plan_phase.update`, `planning_capability.get`, `preference.get`, `record_attachment.get`, `release_notes.{get,update}`, `repositories.update` (`repository`), `review_quality.get`, `run_step.{delete,get,update}` (`step`), `runtime_capabilities.get`, `session.update` (`session`), `software_entity.{get,update}`, `time_summary.get`, `verification.update` (`check`), `workspace.get`.

Many have an obvious ref field that the rule misses, for example `step` on `run_step`, `criterion`, `report`, `check`, `repository`. Phase 2a should either widen the rule or add a per-operation override in the catalog. I did not guess.

## TODO(guidance)

None added. The error texts come from `guidance/agent-text.md` §5. Two are filled in by me where the template has a placeholder:

- Operator-only: `{legacy noun}` is the resource with underscores replaced by spaces, for example `agent routing is an operator action…`. The template says "eight76 {command}", and `cli` already starts with `eight76`, so I print it once.
- Unknown operation: the template has no text for it, so `Unknown operation "{id}".` is a placeholder that needs guidance text (the §5 "unknown resource/action" rows are for `projects_describe`).

## Out-of-scope edits

None. `plans/mcp-tool-surface/guidance/tools.json` shows as modified in `git status` at times. I did not touch it.

## Not done

Nothing in the brief. Deferred to later phases: the tee removal (3a), the `refParam` gaps and shared `context` id handling (2a/2b), and the typecheck errors in the two test files above.

## Notes for the orchestrator

- The tee is the only temporary adapter (D02). It is the `tee:` argument in `server.ts`; Phase 3a deletes it.
- One-time notices (`Guidance could not be verified…`) appear on the first reply of a connection for both direct calls and dispatch; the equality test warms up first.
