---
size: large
---

# Phase 2b: `projects_context`, `projects_session`, `projects_workflow`

Decisions: D01, D03, D05. Plan §3.1, §3.3, §3.5, §6.2. Text: `guidance/tools.json`, `guidance/agent-text.md` §3, §5. Needs Phase 1 committed. Runs in parallel with Phase 2a.

## Goal

A worker or orchestrator can start, orient, run every workflow and end using only these three tools plus 2a's three.

## Owns

- `mcp/src/gateway/context.ts`, `session.ts`, `workflow.ts`, `context-sections.ts`, and tests (new)
- `sdk/src/guidance/agent-instructions.ts`: add `MCP_INSTRUCTIONS` (agent-text §2) and replace the bodies of `AGENT_INSTRUCTIONS`, `WORKER_INSTRUCTIONS` and `ORCHESTRATOR_INSTRUCTIONS` with agent-text §3. Keep `MCP_CHARTER` and `instructionsForProfile` until Phase 3a deletes them.
- `plans/mcp-tool-surface/reports/02b-context-session-workflow-report.md`

## Forbidden

`mcp/src/gateway/index.ts`, `read.ts`, `write.ts`, `describe.ts`, `projection.ts`, `messages.ts` (2a's; import from them once they exist, otherwise put shared helpers in `context-sections.ts` and report it), `mcp/src/operations/**`, `server.ts`, every `*-tools.ts`.

Export `registerContextTools(server, registry, config, getFeatures)` from `context.ts` (and the same pattern for session and workflow). The orchestrator wires them into `gateway/index.ts`.

## Confirm first

- The handlers behind `brief_context`, `execution_context`, `run_context`, `work_context_get`, `project_overview_get`, `software_context`, `guidance_resolve` and `run_handoff`: their inputs, what each needs to know who the caller is, and which of them write (`brief_context` records an attempt).
- How `session_start`/`session_update`/`session_end` resolve the current session (`getRequestSession`, `adoptPidSession` in `agent-session-tools.ts`).
- The role-change path: `registerAgentSessionTools(..., (role) => { … updateProfile(profile) … })` in `server.ts`. Phase 2b must not call `updateProfile`. It keeps happening through the teed legacy path until Phase 3a.

## Steps

1. **Definitions** from `tools.json`, exactly (same rules as 2a step 1).
2. **`projects_context`** (`context.ts`, `context-sections.ts`). Sections, each built by dispatching the existing operation(s) through the registry:

   | Section      | Built from                                                                                   | Summary cap (chars) |
   | ------------ | -------------------------------------------------------------------------------------------- | ------------------- |
   | `assignment` | `context.assignment` ops: `brief_context` when `brief` is given, else `execution_context` when the caller has an execution; omitted when neither | 3,000 |
   | `project`    | `work_context_get`, falling back to `project_overview_get`                                   | 1,200               |
   | `run`        | `run_context` when the caller's execution has a run                                          | 1,200               |
   | `guidance`   | `guidance_resolve` plus the role default for the caller's role (live artifact `projects/<role>-defaults` read through `guidance.get`; fallback: the bundled constant) | 2,000 |
   | `docs`       | `software_context` for `paths`; omitted without `paths`                                      | 1,500               |
   | `handoff`    | `run_handoff`; only when listed in `include`                                                  | 1,500               |

   - `include` picks sections; the default is every section that applies, minus `handoff`.
   - `view: summary` trims each section to its cap at a line boundary and ends a trimmed section with `… (view: "detail" or projects_read for more)`. `view: detail` applies no caps.
   - Text output is `## <Section>` blocks in table order; `structuredContent` is `{ [section]: { text, data } }`.
   - The default result (no `paths`, no `handoff`) must be ≤ 8,000 chars on the fleet fixture. Add a test.
   - Section failures don't fail the call: the section reads `Unavailable: {error text}`.
   - The role: `orchestrator` when the session role or principal role is orchestrator, `worker` when the principal has a delegation grant, else `agent`.
3. **`projects_session`** (`session.ts`): `action` start/update/end maps onto `session.start`/`session.update`/`session.end`.
   - Field mapping: `title`, `role`, `issue`, `stage` → the same names. On start, `tasks[].title` → `plan`. On update, `tasks` → `tasks`. `note` → `note`. `outcome`, `summary`, `changedPaths`, `acknowledgements` → the same on end.
   - A field sent with the wrong action fails with `TODO(guidance): field not valid for action text` and records it.
   - The role change on start must still reach authorization (it does, through the wrapped legacy handler's callback). Don't add a second path.
4. **`projects_workflow`** (`workflow.ts`): `name` → the route `workflow` op whose id equals `name` (§6.2 list).
   - Unknown name → workflow-unknown text.
   - `dryRun`: when the op input has native `dryRun`/`preview`, set it; otherwise validate only and return the dry-run header with the normalized input.
   - `confirm` is required for `delegate.cancel`, `plan.supersede`, `run.complete` and `execution.report_promote`.
   - `idempotencyKey`: reuse 2a's `idempotency.ts` once it exists. Until then, leave `TODO(phase-2a)` and the orchestrator wires it at review.
5. **Instructions.** Add `MCP_INSTRUCTIONS` (agent-text §2 verbatim) to `sdk/src/guidance/agent-instructions.ts` and replace the three role defaults with agent-text §3 (3.3: the existing orchestrator text with the §7 substitutions and the rewritten "Trust notices" sentence). Don't change the seed slugs.

## Display names and result lines (added 2026-11-16 by the original orchestrator)

- Each tool gets `title` from `tools.json`, set both as the top-level `title` and as `annotations.title`.
- Keep the property order of `tools.json` in the emitted schema (`resource`, `action` first; `name` first for workflows; `action` first for sessions), so clients that preview arguments show the operation first.
- Every result starts with the first line in `guidance/agent-text.md` §5.1. Test it for each tool.

## Tests

- `gateway/context.test.ts`: worker with a brief (assignment from `brief_context`, attempt recorded once), orchestrator without a brief, `paths` → docs section, a section failure isolated, the summary caps, the default size ≤ 8,000, and `detail` uncapped.
- `gateway/session.test.ts`: start/update/end mapping, a wrong-action field rejected, and the end result equal to legacy `session_end` on the fixture.
- `gateway/workflow.test.ts`: `docs.check` and `execution.report` through the workflow equal the legacy tool results, plus unknown name, confirm and dry run.
- `sdk` tests that snapshot instructions: update the snapshots, and list them in the report.

Run `pnpm --dir mcp exec vitest run src/gateway/context.test.ts src/gateway/session.test.ts src/gateway/workflow.test.ts`, then `pnpm --dir sdk exec vitest run src/guidance`, then both packages' typecheck once.

## Done when

The end-to-end flow in plan §5 Phase 2 (context → read → write → docs.check → execution.report → session end) passes in `mcp/src/gateway/flow.test.ts` using only gateway tools. You write that test; the orchestrator runs it after wiring 2a + 2b.
