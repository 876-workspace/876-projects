# Phase 2b report: projects_context, projects_session, projects_workflow

Branch `feature/mcp-tool-surface`. Nothing committed, `mcp/dist` not built. Finished from a partly implemented, uncommitted tree.

## What changed

- New in `mcp/src/gateway/`: `context.ts`, `context-sections.ts`, `session.ts`, `workflow.ts`; tests `context.test.ts`, `session.test.ts`, `workflow.test.ts`, `flow.test.ts`.
- `mcp/src/gateway/index.ts`: wires `registerContextTool`, `registerWorkflowTool`, `registerSessionTool` next to 2a's three (the orchestrator's wiring step, done here as asked). `server.ts` already calls `registerGatewayTools`.
- `sdk/src/guidance/agent-instructions.ts`: added `MCP_INSTRUCTIONS`, replaced the bodies of `AGENT_INSTRUCTIONS`, `WORKER_INSTRUCTIONS`, `ORCHESTRATOR_INSTRUCTIONS`. `MCP_CHARTER` and `instructionsForProfile` kept. Seed slugs unchanged. Every line of `MCP_INSTRUCTIONS` was checked to occur verbatim in `guidance/agent-text.md`.
- `sdk/src/guidance/agent-instructions.test.ts` (new): the six-tool and length checks, and orchestrator reads worker state through `projects_read`.
- Snapshots: no existing sdk snapshot needed updating; the new test file replaces them. `mcp/src/vocabulary-instructions.test.ts` and `mcp/src/server.test.ts` were updated for the new text.

## Decisions made

- Idempotency: `workflow.ts` uses 2a's `idempotency.ts`; no `TODO(phase-2a)` remains.
- `context.ts` has a local unknown-project text `TODO(guidance): project unknown text`.
- `session.ts` does not call `updateProfile`; the role change stays on the teed legacy path.

## Checks

- `pnpm --dir mcp exec vitest run src/gateway` (includes context, session, workflow, flow) → 10 files, 59 tests passed → observed
- `flow.test.ts` (context → read → write → docs.check → execution.report → session end, gateway tools only) → passed, inside the run above → observed
- `pnpm --dir sdk exec vitest run src/guidance` → 7 files, 97 tests passed → observed
- `pnpm --dir mcp test` → 94 files, 886 tests passed → observed
- `pnpm --dir mcp typecheck` → 3 errors in `src/format.test.ts` and `src/handlers.delivery.test.ts`, not gateway code → observed
- `pnpm --dir sdk typecheck` (heap capped at 2.5 GB) → 1 error in `src/resources/reviews.test.ts(83)` (review finding fixture missing `cause`, `attribution`, `evidence`); file unmodified → observed

## TODO(guidance) list

- `project unknown text` (`context.ts`)
- `field not valid for action text` (`messages.ts`, shared with 2a)

## Contradictions found

None blocking. `execution_report_submit` was not called: this session has no `PROJECTS_CALLER_EXECUTION_ID`, so `execution_context` fails with `auth/missing-caller-identity`. Presence could not be verified from here.

## What is left

Nothing for this phase. The typecheck errors above are in other files.
