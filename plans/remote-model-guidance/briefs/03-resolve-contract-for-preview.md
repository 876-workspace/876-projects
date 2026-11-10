# Phase 03 — Resolve contract for Console preview (876-projects)

**Goal:** Give Console preview everything it needs from the **existing** `guidance.resolve`/`detail` path. Closes G5-G8.

**Files:** `sdk/src/types/guidance.ts`, `sdk/src/guidance/resolver.ts` (+ tests), `apps/api/src/modules/guidance/guidance.service.ts` and controller/routes only if inputs need exposing, `mcp/src/guidance-tools.ts` if tool schema mirrors the contract.

## Required changes
1. Resolver item for `model-guide` adds `matchedBy: ModelMatch[]` (all levels that matched; `modelMatch` remains the most specific and the order key). Additive field, schema in `types/guidance.ts`.
2. Resolve result exposes per-model identity used: `{ requested, modelKey, modelFamily, modelDeveloper, resolved: boolean }` (already computed in the `targets` loop and for `input.model`; surface the single-model case the same way). Unresolved yields `MODEL_UNRESOLVED` with the requested string; never an invented developer.
3. Confirm `guidance.resolve` accepts `model`, `harnessKey`, `role`, `workIntent`, `channel`, `targets[]` (max length bounded) for operator-authorized callers without an `executionId`, and does **not** record exposures when no execution is present.
4. Full published body for preview: reuse `detail`/revision fetch by `revisionId`; if the operator-authorized API lacks "get revision body by id for the published revision", add the minimal read to the existing guidance controller (no new module).
5. Draft integrity: resolve must never select a draft revision. Test: a saved-unpublished revision is absent in stable and canary.
6. Developer matching stays exact (D5). Document that keys are lower-case catalog developer ids.
7. Export new types from the SDK public entry (`sdk/package.json` subpath if needed) — this is the contract the monorepo pin must adopt.

## Tests
Resolver: Google-wide excludes Anthropic; `gemini-*`; exact family; multi-model keys; developer+model match-any; `matchedBy` lists both levels while appearing once; order; canary vs stable revision selection; retired/unpublished excluded; unknown identity warning. Service: operator-authorized `model` preview returns identity + warning; unauthorized caller refused.

## Done when
Report lists the final TypeScript shapes, observed test results, and the commit SHA the monorepo must pin.
