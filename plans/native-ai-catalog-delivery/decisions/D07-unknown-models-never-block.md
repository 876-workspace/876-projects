# Unknown models never block work and are matched after every sync

## Context

`resolveCatalogModel` (`apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts`) never throws and records an `AiModelObservation` for an unknown identifier. `reconcileObservation` in `ai-catalog.observation-repository.ts` backfills `canonicalModelKey`, `modelFamily`, `modelDeveloperOrgKey` and `modelProviderKey` on matching executions when an operator resolves an observation. Automatic matching (`reconcileExactObservations` in `ai-catalog.reconciliation.ts`) runs only after a seed apply or through `pnpm ai-catalog:reconcile`, so an observation stays unresolved until someone runs a script. On the CLI side, `validateHarnessModel` in `cli/src/daemon/preflight.ts` already warns rather than refuses on an unknown model.

## Decision

- No path in the API, CLI or MCP refuses a launch, a session, a usage record or a report because a model, effort or family is unknown. Only an empty or malformed model token (`isValidModelToken`) is refused.
- Every successful sync run (Phase 2) ends with `reconcileExactObservations` over all unresolved observations, paged until done, inside the sync's transaction boundary used today by the seed.
- Automatic resolution uses the same backfill as manual resolution, so past executions gain their canonical model, family, developer and provider. The backfill also fills `reasoningCanonical` when the raw identifier carried an effort suffix (D08).
- An observation that no source can match stays `unresolved` and appears in the administration inbox (Phase 13). Fuzzy or "looks similar" matches are only suggested, never applied.
- A catalog model is never deleted by a sync. An upstream model that disappears gets `lifecycle: 'retired'` only when models.dev marks it so; otherwise the row is left as is.

## Rationale

Execution tracking and delegation must never depend on catalog completeness. Running exact reconciliation on every sync closes most gaps within an hour of a model appearing upstream.

## Alternatives considered

- Refuse unknown models until an operator approves them: the failure PROJ-91 and PROJ-100 describe.
- Fuzzy auto-merge: wrong merges corrupt reports and are hard to undo.

## Consequences

Phase 3 wires reconciliation into the sync and extends the backfill. Phase 5 removes the remaining launch refusals tied to profiles.
