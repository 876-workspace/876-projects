# Phase 2c: Model guidance in the MCP

Size: S. Worker: Gemini (agy2). Parent: `briefs/02-model-guidance.md`, section "MCP". Depends on 01d and 02b (accepted).

## Goal

Agents read the new `guidance_resolve` and `brief_context` descriptions, can pass `model` and `targets`, see one line per target in the result, and workers get their model guidance through `brief_context`. Proven by the MCP tests and typecheck below.

## Context

- `mcp/src/guidance-tools.ts`, `registerGuidanceTools`: `guidance_resolve` is registered with `description: '…'` and `inputSchema: guidanceResolveInputSchema`. The parameter descriptions for `model` and `targets` come from the SDK schema (02a), so do not redefine them. After 01d the handler text is `[settingsLine, cardLines].filter(Boolean).join('\n')`.
- `mcp/src/tool-definitions.ts` ~1396: the `brief_context` registration and its `description`.
- `mcp/src/handlers.ts` `handleBriefContext` (~3036): after the join, `const id = joined.data.execution.id`; then `client.delivery.briefs.context(config.organizationId, parsed.data.brief)`. Note that `id` is declared inside the `try` block.
- SDK `briefs.context(org, briefId, options)` accepts `{ executionId?: string }` (02b).
- Agent-facing text: `guidance/tools.md` §Phase 02 (both descriptions) and `guidance/runtime-text.md` §2 ("Target results").

## Scope

You may change only: `mcp/src/guidance-tools.ts`, `mcp/src/tool-definitions.ts` (the `brief_context` description only), `mcp/src/handlers.ts` (`handleBriefContext` only), and their tests.

## Steps

1. Replace the `guidance_resolve` `description` with the exact text in `guidance/tools.md` §`guidance_resolve`.
2. In the `guidance_resolve` handler, after the card lines, append one line per `result.targets` entry. The format is exactly `runtime-text.md` §2 "Target results":

```ts
const harness = target.input.harness ?? 'any'
const model = target.input.model ?? 'any'
const line =
  target.resolved === null
    ? `Target ${harness}/${model}: model not in the catalog; no model guidance`
    : target.guidance.length
      ? `Target ${harness}/${model}: ${target.guidance.map((g) => g.slug).join(', ')}`
      : `Target ${harness}/${model}: no model guidance`
```

The final text is `[settingsLine, cardLines, ...targetLines].filter(Boolean).join('\n')`. Put the target-line construction in a small exported function `targetLines(targets)` so it can be tested.

3. Replace the `brief_context` `description` in `tool-definitions.ts` with the exact text from `guidance/tools.md` §`brief_context`.

4. In `handleBriefContext`, declare `let executionId: string | undefined` before the `try`, set `executionId = id` after the join succeeds, and call `client.delivery.briefs.context(config.organizationId, parsed.data.brief, executionId ? { executionId } : {})`. Check the SDK method's third parameter type after 02b. If the existing third parameter is `RequestOptions`, 02b added `executionId` to it, so pass `{ executionId }`.

## Tests to write

1. `targetLines` returns the exact three line forms (guidance, none, unresolved), with `any` for a missing harness or model.
2. The `guidance_resolve` handler with mocked `targets` appends the lines after the card lines.
3. `handleBriefContext` passes `{ executionId: <joined id> }` to `briefs.context` when the join succeeds, and `{}` when it fails.
4. The registered descriptions equal the `guidance/tools.md` strings (assert the full strings).

## Done when

- `pnpm --filter @876/projects-mcp exec vitest run <the touched test files>` passes. Observed.
- MCP typecheck clean (shared rules §4). Observed.

## Not in this brief

API (02b). Console (13b).

## Report

`plans/preferences-and-planning-records/reports/02c-model-guidance-mcp-report.md`.
