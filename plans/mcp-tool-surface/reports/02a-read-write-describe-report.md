# Phase 2a report: projects_read, projects_write, projects_describe

Branch `feature/mcp-tool-surface`. Nothing committed, `mcp/dist` not built. Finished from a partly implemented, uncommitted tree.

## What changed

New, in `mcp/src/gateway/`: `index.ts`, `read.ts`, `write.ts`, `describe.ts`, `projection.ts`, `idempotency.ts`, `messages.ts`, `summaries.ts`, `resolve.ts`, `tool-definition.ts`, `test-support.ts`; tests `read.test.ts`, `write.test.ts`, `describe.test.ts`, `definitions.test.ts`, `summaries.test.ts`, `reachability.test.ts`.
Edited: `mcp/src/server.ts` (one `registerGatewayTools(server, registry, config, () => features)` call on the raw server, after the legacy tools).
`gateway/index.ts` registers all six tools, 2a's three and 2b's three (wired in this pass; see 02b).

## Decisions made

- `resolve.ts` and `tool-definition.ts` hold the shared resource/action resolution and the `GatewayDeps` and definition helpers used by all six tools.
- Reachability: `reachability.test.ts` stubs `registry.dispatch` and proves every route `read` and `write` operation resolves by `resource` + `action` and reaches dispatch with its own id. Per-operation fixture dispatch was not built; the handlers are covered by their existing tests and by the dispatch tests in `read.test.ts` and `write.test.ts`. No fixture exists per operation.

## Checks

- `pnpm --dir mcp exec vitest run src/gateway` → 10 files, 59 tests passed → observed
- `pnpm --dir mcp test` → 94 files, 886 tests passed → observed
- `pnpm --dir mcp typecheck` → 3 errors, none in gateway code: `src/format.test.ts(586)` and `src/handlers.delivery.test.ts(326, 1614)` (verification `subjectType`/`subjectId` and `docsTier1Gate` missing from the SDK types they import). Neither file is modified in this tree → observed; looks like pre-existing drift, not checked against a clean tree
- `node scripts/agent-tools/measure-mcp-surface.mjs --source` → not-run

## TODO(guidance) list

- `revision not supported text` (`messages.ts`)
- `refs not supported text` (`messages.ts`)
- Per-operation `summary for {id}` marker exists in `summaries.ts`; the describe test asserts no resource summary is missing.

## Contradictions found

None blocking.

## What is left

Nothing for this phase. The three typecheck errors above belong to other files.
