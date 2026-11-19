---
title: AI model and harness runtime identity
summary: Evidence-first resolution order, observation uniqueness, telemetry attribution, and out-of-band catalog reconciliation in ai-catalog.
layer: internals
kind: architecture
sources:
  - apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts
  - apps/api/src/modules/ai-catalog/ai-catalog.attribution.ts
  - apps/api/src/modules/ai-catalog/ai-catalog.reconciliation.ts
  - apps/api/src/modules/ai-catalog/ai-catalog.discovery.ts
  - apps/api/src/modules/ai-catalog/ai-catalog.enrichment.ts
  - sdk/src/ai-runtime.ts
  - sdk/src/ai-execution-runtime.ts
replaces:
  - /root/projects/876-projects/docs/projects/ai-runtime-identity.md
---

# AI model and harness runtime identity

876 Projects records raw runtime evidence before attempting to resolve a catalog model. Unknown models and unknown harness keys are first-class execution data: a catalog miss never blocks a Run and never guesses or substitutes a similar-sounding model name.

## Eight distinct identity dimensions

There is no cross-provider universal model UUID. Keep every dimension distinct across storage and telemetry:

| Dimension | Meaning |
| --- | --- |
| Harness / controller | Tool executing the run and any controller orchestrating it |
| Developer | Organization that created the model |
| Serving provider | Service reporting that it serves the model |
| Gateway / route | Path and deployment namespace used to reach the serving provider |
| Requested model | Opaque identifier requested (possibly a mutable alias) |
| Response model | Opaque identifier reported in the provider response (preferred for display when present) |
| Registry revision | Pinned repository revision (such as a commit SHA), when reported |
| Artifact digest | Content digest of an identified weight/manifest artifact, when available |

## Database-only execution resolution order

At execution registration, `ai-catalog.resolver.ts` makes **zero network calls** and resolves strictly against database state in five ordered steps:

1. **Reviewed tenant observation:** Exact match on `(tenant, rawNormalizedId, harness, route, reportedProvider)`. Normalization trims whitespace while preserving case.
2. **Exact provider or harness/route binding:** Exact serving-provider binding (`AiProviderModel`); otherwise exact `(harness, route)` binding (including explicitly unqualified routes — never falling back to an arbitrary route).
3. **Scoped alias, canonical key, then global alias:** Compatible scoped aliases precede global names. When a serving provider is explicitly supplied, a native-provider match or explicit provider binding is required before assigning a global catalog identity (a creator prefix alone never proves the serving provider).
4. **Source-qualified external reference:** Requires an explicit source namespace before consulting external IDs.
5. **Durable unresolved observation:** Persists the raw value intact under the uniqueness tuple `(tenant, rawNormalizedId, harness, route, reportedProvider)` so identical unknown IDs from different providers never overwrite one another.

### Attribution invariants

- **Raw evidence beats stale keys:** A supplied raw identifier overrides a coarse legacy `modelKey`, and provider attribution never inherits from a stale legacy key.
- **Exact icon/brand matching:** Catalog logos require an exact catalog identifier match (case-sensitive); display formatting never attaches a familiar brand logo to an uncatalogued string.
- **Independent harness identity:** Harness identity is established by native adapters, wrapper/process registration, or bound observer credentials — never by MCP install state, config files, or text self-identification. Recording an unknown harness never implies telemetry-decoding support.
- **Multi-scope telemetry integrity:** Mixed telemetry service names are checked across every scope rather than silently collapsed to `null`; span metadata distinguishes exporter-header identity from resource identity.
- **Safe reviewed reconciliation:** Approving an observation fills only executions without a canonical model and never mutates raw identifiers or overwrites existing attributions. Provider-qualified observations do not retroactively backfill historical executions lacking an original reported-provider column.

## Out-of-band server-side discovery (`ai-catalog:reconcile`)

Administrators run discovery outside the execution write path:

```bash
pnpm --filter @876/projects-api ai-catalog:reconcile --limit=200 --enrich
```

Pass `--starting-after=<nextCursor>` to paginate. Reconciliation first applies existing exact catalog matches, then enriches unresolved observations from fixed public hosts (outside database transactions, with redirect rejection, timeouts, response-size caps, and per-batch caching; credentials are never forwarded):

- **models.dev:** Downloads the public catalog once per batch and matches exact `(reportedProvider, modelId)` locally so private identifiers are never transmitted.
- **Vercel:** For explicit Vercel provider hints, matches exact `creator/model` IDs locally (without inferring upstream serving providers).
- **Hugging Face:** Only for explicit `huggingface` provider hints; accepts `owner/repo` or `owner/repo@revision` and stores the returned commit SHA as candidate enrichment (never sends arbitrary slash-shaped private strings).

Discovery results populate the observation's optional `enrichment` candidate field only — they never auto-create canonical models, aliases, or provider bindings, and never rewrite historical Runs.

{% used-by targets=["concept:PROJ/projects-domain-model", "architecture:CLOUD/server-guidance-delivery-and-auth"] %}
- Execution creation and runtime observation (`apps/api/src/modules/ai-catalog/`).
- Server Guidance model-identity matching (`apps/api/src/modules/guidance/guidance.service.ts`).
{% /used-by %}

{% source path="apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts" role="owner" /%}
{% source path="apps/api/src/modules/ai-catalog/ai-catalog.attribution.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/ai-catalog/ai-catalog.reconciliation.ts" role="owner" /%}
{% source path="apps/api/src/modules/ai-catalog/ai-catalog.discovery.ts" role="owner" /%}
{% source path="apps/api/src/modules/ai-catalog/ai-catalog.enrichment.ts" role="owner" /%}
{% source path="sdk/src/ai-runtime.ts" role="owner" /%}
{% source path="sdk/src/ai-execution-runtime.ts" role="owner" /%}
