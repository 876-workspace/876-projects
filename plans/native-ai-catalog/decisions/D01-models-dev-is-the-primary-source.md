# models.dev is the primary source for models, developers, providers and prices

## Context

The catalog tables exist (`apps/api/prisma/schema/ai-catalog.prisma`) but are filled only by hand-written seed files in `sdk/src/ai-catalog/seed/models/*.ts` (14 developer files). The live catalog on 2026-12-06 held 14 models and none of `claude-sonnet-5-5`, `gpt-6.2-sol` or `gemini-4-neon`, all of which the fleet runs daily. `apps/api/src/scripts/sync-ai-catalog.ts` refuses every source except `seed`. New models appear weekly; a code edit and redeploy per model does not keep up (PROJ-100, PROJ-91).

models.dev (MIT licence, `github.com/anomalyco/models.dev`) publishes, checked 2026-12-06:

- `https://models.dev/catalog.json` (7.3 MB): `providers` (327, each with `id`, `name`, `doc`, `api`, `npm`, `env`, `models`) and `models` (684 canonical models keyed `lab/model`, 91 labs, 288 families).
- Each canonical model: `id`, `name`, `description`, `family`, `attachment`, `reasoning`, `reasoning_options` (for example `[{type: 'effort', values: ['low','medium','high','xhigh','max']}]`), `tool_call`, `structured_output`, `temperature`, `knowledge`, `release_date`, `last_updated`, `modalities`, `open_weights`, `limit.context`, `limit.output`, `weights`.
- Each provider offering: the same fields plus `cost` (`input`, `output`, `cache_read`, `cache_write`, optional `reasoning`, `context_over_200k`, `tiers`), `experimental.modes.fast.cost` and `canonical_model_id`.
- An `ETag` header, so an unchanged catalogue costs one conditional request.
- Every model the fleet runs (GPT-6.2 Sol, GPT-6.1 Terra, Claude Sonnet 5.5, Claude Opus 5.5, Gemini 4 Neon, Hydrogen and Argon, Muse Spark, DeepSeek V4, Kimi K3, GLM 5.4) with its effort levels.

## Decision

- 876 Projects keeps its own database catalog. models.dev is its primary upstream for developers (labs), model families, canonical models, providers, provider offerings, capabilities, limits, effort levels and list prices.
- The hand-written model seed files are deleted. The hand-written seed keeps only what models.dev does not hold: harnesses, harness-model bindings and their option descriptors, harness-scoped aliases, routes, harness failure messages and AI plans.
- OpenRouter (`https://openrouter.ai/api/v1/models`, public, no key) is a second source for models that appear there before models.dev. Hugging Face is used only to look up an unknown identifier that names a Hugging Face repository.
- Direct provider APIs (OpenAI, Anthropic, Google model lists) are not used in this delivery; they need keys and add little over models.dev.

## Rationale

models.dev already does the research and normalisation across 327 providers, with an explicit link from each provider offering to its canonical model. Keeping our own tables means our IDs, history, observations and reports never depend on upstream availability, and a wrong upstream value can be overridden locally.

## Alternatives considered

- Keep the hand-written seed: proven stale within weeks.
- Read models.dev live on every request: makes launches and reports depend on a third-party site.
- Fork models.dev's TOML files into the repository: we would maintain 10,000 provider-model rows ourselves.

## Consequences

`sdk/src/ai-catalog/seed/models/` and the model part of the seed tests go. A source adapter, a sync service and a scheduled job are added (Phase 2). Source precedence is D06.
