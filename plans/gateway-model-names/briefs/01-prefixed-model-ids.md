# Catalog lookup of prefixed model ids

Issue: PROJ-1398 · Report: `plans/gateway-model-names/reports/01-prefixed-model-ids.md`

## Objective

A model id with a gateway or vendor prefix finds its catalog model.

## Current code

- `sdk/src/shared/ai-branding/model-id.ts`: `parseModelId` already splits routes and vendor from `baseModelId`. Nothing calls it outside its tests.
- `src/ai/catalog/model-name.tsx` says "Unknown model" when `isCatalogModelKey(modelKey)` is false. `agent-row.tsx` passes `execution.modelKey`, which the API resolves.
- `cli/src/model-catalog.ts`, about line 371, and `apps/api/src/modules/guidance/guidance.service.ts`, lines 389 and 419, warn that the model is not in the catalog.
- `prettifyModelName` in `src/features/agents/presence/identity.ts` strips a fixed list of vendors.

## Requirements

- [ ] One lookup in the SDK or the API's `ai-catalog` module: the exact key and recorded aliases first, then `parseModelId(id).baseModelId`, with its vendor when the catalog knows the developer. It answers only when exactly one model matches. `zai`, `z-ai`, `zai-org`, `zhipu` and `zhipuai` are the same vendor.
- [ ] A variant such as `:free`, `:thinking` or `:tee` is never matched to the plain model unless the catalog has no such variant; then the plain model is used and the reported id is kept.
- [ ] The API uses it where it resolves an execution's `modelKey`, when it is recorded and when an older one is read, so existing sessions are right without a backfill. The launcher and the guidance lookup use it too.
- [ ] The reported id is stored and shown in the tooltip as it is now. Prices and usage keep using the route's own id where they do today: name it in the report if a price would change.
- [ ] When nothing matches, the row shows the reported name, and the tooltip says "Not in the AI catalog".

## Tests

`zai/glm-5.4`, `deepseek/deepseek-v4.1-flash`, `openrouter/anthropic/claude-sonnet-5.6`, a variant, two models with one base name, and an unknown model.

## Constraints

- Follow `AGENTS.md`. Change nothing else. No migration.
- Port 5432 on this machine is a live database. Never connect to it.
- Don't commit, push or start other agents.

## Verification

The tests beside each changed file, and the type checks of `sdk`, `cli`, the web app and `apps/api` (`NODE_OPTIONS=--max-old-space-size=12288`).

## Deliverables

The uncommitted change and the report.
