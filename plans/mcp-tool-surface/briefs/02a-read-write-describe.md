---
size: large
---

# Phase 2a: `projects_read`, `projects_write`, `projects_describe`

Decisions: D01, D03, D04, D05. Plan §3.1, §3.5, §6. Text: `guidance/tools.json`, `guidance/agent-text.md` §4–§6. Needs Phase 1 committed.

## Goal

Three gateway tools that reach every read and write operation in the registry, with batching, projections, dry runs, confirmation and idempotency. They're registered **in addition to** the legacy tools until Phase 3a.

## Owns

- `mcp/src/gateway/index.ts` (new): `registerGatewayTools(server, registry, config, getFeatures)`. You create it with your three tools. Phase 2b adds its three in its own files, and the orchestrator wires them into this index at review.
- `mcp/src/gateway/read.ts`, `write.ts`, `describe.ts`, `projection.ts`, `idempotency.ts`, `messages.ts`, `summaries.ts`, and tests (new)
- `mcp/src/server.ts`: one call to `registerGatewayTools` on the **raw** server (not the wrapped chain; the operations are already wrapped)
- `plans/mcp-tool-surface/reports/02a-read-write-describe-report.md`

## Forbidden

`mcp/src/operations/**` (Phase 1's code; report any bug you find there), every `*-tools.ts`, `tool-definitions.ts`, `handlers.ts`, `gateway/context.ts`, `gateway/session.ts`, `gateway/workflow.ts`.

## Confirm first

- `buildProjectsMcpServerWithRegistry` exists and the registry holds route `read`/`write` operations with `refParam`.
- How existing list handlers name paging params (`cursor`, `limit`, `pageSize`, …). Map `cursor`/`limit` onto whichever the operation has; when it has none, return the first `limit` items and no cursor.

## Steps

1. **Definitions.** Register each tool with the name, description, annotations and input schema from `guidance/tools.json`, exactly. Express the schemas in Zod so the emitted JSON Schema matches `tools.json` apart from key order. Emit no `$schema` key and no `outputSchema`.
2. **`messages.ts`.** Every user-visible string from `agent-text.md` §5 as functions with typed placeholders. No other text.
3. **Resolve.** `resource` + `action` → operation id `${resource}.${action}`. `projects_read` accepts only route `read`, `projects_write` only route `write`. A route `workflow`/`context`/`session` id gets the "wrong tool" message naming the right tool; route `cli` gets the operator-only message.
4. **`projects_read`.**
   - With `refs` (≤ 25): one dispatch per ref with `{ ...filter, [refParam]: ref }`, run with concurrency 5, results in ref order.
   - Without `refs`: one dispatch with `filter` plus mapped paging.
   - A ref that errors with not-found or not-authorized reads `{ref}: not found.` (same text for both).
   - `action` defaults to `get`.
5. **`projects_write`.**
   - ≤ 25 items; one dispatch per item, sequential, in order, with `{ ...item.input, [refParam]: item.ref }` (no `ref` on create).
   - `expectedRevision`: when the operation's input has a revision/version param, map onto it. Otherwise, with `expectedRevision` set, fail that item with `TODO(guidance): revision not supported text` and record it.
   - **Confirm**: actions `delete`, `unlink`, `supersede`, `mark_duplicate`, `cancel` and `complete` require `confirm: true`; without it, fail the whole call with the confirm-required text and write nothing.
   - **Dry run**: validate every item (the registry's validation) and return the dry-run header plus each item's normalized input. Call no handler. Exception: an operation whose input has a native `dryRun` or `preview` boolean gets it set and is called.
   - **Idempotency** (`idempotency.ts`): an in-process LRU (500 entries, 1 h) keyed by `idempotencyKey` + resource + action + a hash of the items. A repeat returns the stored result with the duplicate-key text. Document in a code comment that it's per MCP process.
   - **Result**: a single item returns the operation's result unchanged, apart from projection. Multiple items return the mixed-batch header and per-item lines, with `structuredContent: { results: [{ index, ref, ok, id?, error? }] }`.
6. **`projection.ts`.**
   - `view: summary` (default): from each result's `structuredContent`, keep `id`, `key`, `number`, `title`, `name`, `status`, `state`, `priority`, `updatedAt`, `url`, `count`, `total`, `nextCursor` and arrays of such objects, at most 2 levels deep. Text is one line per record: `{key|id} — {title|name} ({status|state})`. When there's no `structuredContent`, keep the first 1,500 chars of text followed by `… (view: "detail" for more)`.
   - `view: detail`: unchanged.
   - `fields`: keep only those keys (dot paths allowed) from `structuredContent`, and render text as `key: value` lines.
   - Live-guidance and notice lines appended by the wrappers must survive projection. Identify them by the markers the wrappers use (read `live-guidance.ts` and `notice-appender.ts`) and append them after the projected text.
7. **`projects_describe`** (`describe.ts`, `summaries.ts`): output exactly in the forms of `agent-text.md` §4, filtered by `registry.allowedFor(config, features)`.
   - Operation summaries follow §6.
   - Resource summaries come from `plan.md` §6.1; store them in `summaries.ts` as a const map. A registry resource missing from the map gets `TODO(guidance): resource summary`.
   - The operator-only line lists route `cli` ops with their `cli` command.

## Display names and result lines (added 2026-11-16 by the original orchestrator)

- Each tool gets `title` from `tools.json`, set both as the top-level `title` and as `annotations.title`.
- Keep the property order of `tools.json` in the emitted schema (`resource`, `action` first; `name` first for workflows; `action` first for sessions), so clients that preview arguments show the operation first.
- Every result starts with the first line in `guidance/agent-text.md` §5.1. Test it for each tool.

## Tests

- `gateway/read.test.ts`: multi-ref get, list with limit/cursor mapping, not-found sameness, wrong-tool message, summary/detail/fields projection, and notice lines preserved.
- `gateway/write.test.ts`: single and multi-item writes, a per-item authorization failure (worker delegation fixture) not blocking the others, confirm required, dry run calls no handler (spy), the idempotency repeat, and > 25 items refused.
- `gateway/describe.test.ts`: no-arg output under worker vs orchestrator configs differs exactly by the policy, a resource listing, an action schema with no `$schema`, and a feature-off operation omitted.
- `gateway/definitions.test.ts`: the three tools' emitted definitions equal `tools.json` entries (deep-equal after key sort).

Run `pnpm --dir mcp exec vitest run src/gateway`, then the full `pnpm --dir mcp test` once, then `pnpm --dir mcp typecheck`.

## Done when

Every route `read`/`write` row of `inventory.csv` is reachable through `projects_read`/`projects_write` (add a table-driven test that dispatches each with a minimal fixture input, or records `no fixture` for that op in your report), and all tests and typecheck pass.
