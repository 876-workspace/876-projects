# Source precedence for catalog fields

## Context

`apps/api/src/modules/ai-catalog/ai-catalog.merge.ts` already merges by source priority (`CATALOG_SOURCE_PRIORITIES`: manual 1000, provider-api 900, harness 800, aggregator 700, seed 500, runtime 100) and keeps a higher-confidence value when a lower-confidence source disagrees.

## Decision

- Source rows: `manual` (operator edits, 1000), `models-dev` (`aggregator`, 750), `openrouter` (`aggregator`, 650), `huggingface` (`aggregator`, 600), `seed` (500), `runtime-observation` (100).
- `CATALOG_SOURCE_PRIORITIES` gains explicit entries for `models-dev`, `openrouter` and `huggingface`, and `catalogSourcePriority` maps those keys. Unknown keys keep the aggregator default.
- Harness-specific data (harness-model bindings, harness option descriptors, harness aliases) is owned by the `seed` and `harness` sources only; models.dev never writes harness rows.
- OpenRouter may create a model that models.dev does not yet have. When models.dev later lists it, models.dev's values replace OpenRouter's because of its higher priority, and the row's `sourceKey` becomes `models-dev`.
- Per-field provenance is not added. The row's `sourceKey`, the external references and the sync-run history are enough until two sources disagree in practice.

## Rationale

Reuses the merge code that exists and is tested, with one new ordering.

## Alternatives considered

- Field-level provenance table: more storage and code for a problem not yet seen.

## Consequences

Phase 2 adds the constants and tests that a seed value never overwrites a models.dev value, and that a manual value is never overwritten.
