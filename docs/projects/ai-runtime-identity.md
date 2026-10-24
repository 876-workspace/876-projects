# Model and harness identity

876 records runtime evidence before resolving a catalogue model. Unknown models
and harness keys are valid execution data. A catalogue miss must never block a
run or substitute the closest familiar name.

## Standards and upstream identifiers

There is no cross-provider model UUID or universal model lookup API. A hash of a
name makes a deterministic database key, not proof that two deployments serve
the same model. Keep these dimensions distinct:

| Dimension            | Meaning                                                          |
| -------------------- | ---------------------------------------------------------------- |
| Harness / controller | The tool executing the run, and any tool controlling it          |
| Developer            | The organization that created the model                          |
| Serving provider     | The service reporting that it serves the model                   |
| Gateway / route      | The path and deployment namespace used to reach the service      |
| Requested model      | The opaque identifier requested, possibly a mutable alias        |
| Response model       | The opaque identifier reported in the response                   |
| Registry revision    | A pinned repository revision, when actually reported or resolved |
| Artifact digest      | The digest of an identified artifact, when available             |

OpenTelemetry separates `gen_ai.provider.name`, `gen_ai.request.model`, and
`gen_ai.response.model`. These are conventions for reporting evidence, not model
authentication. Vercel's `creator/model-name` prefix identifies the creator;
its endpoint/provider list is a separate routing dimension. Hugging Face uses
`owner/repo` and a commit SHA for a pinned repository revision. A repository SHA
does not identify one weight file or prove which weights served a request.
A weight digest likewise needs artifact/manifest and quantization context.

Sources checked on 2026-10-22:

- [OpenTelemetry GenAI attributes](https://opentelemetry.io/docs/specs/semconv/registry/attributes/gen-ai/)
- [Vercel discovery and creator/provider distinction](https://vercel.com/docs/ai-gateway/models-and-providers)
- [Hugging Face Hub API](https://huggingface.co/docs/hub/en/api)
- [models.dev APIs and logos](https://models.dev/)

## Findings in the standalone repository

The repository already has `AiModel`, `AiHarness`, `AiProviderModel`, routes,
scoped aliases, external references, observations, and per-execution runtime
snapshots. Replacing those with a new `model://` scheme would duplicate existing
identity machinery. This implementation instead closes these gaps:

1. A canonical-looking deployment name previously won before a tenant alias.
   Reviewed observations and scoped bindings/aliases now precede global names.
2. A coarse legacy `modelKey` could win over a more precise raw observation.
   A supplied raw identifier is now authoritative lookup evidence. Provider
   attribution also stops inheriting a provider from a stale legacy key.
3. Identical unknown IDs from different reported providers shared an observation
   and could overwrite the provider hint. Provider is now part of the database
   uniqueness constraint and reviewed-observation lookup.
4. Harness binding lookup could fall back to an arbitrary route. Bindings now
   require an exact route, including an explicitly unqualified route.
5. External IDs could resolve without a source namespace. Execution resolution
   now requires the source before considering an external reference.
6. Telemetry selected the request model ahead of the response model. Both are
   retained as scalar evidence, alongside serving provider; the legacy `model`
   display value prefers the response when present.
7. Aggregating mixed telemetry service names to null could hide a contradiction
   behind a header. Every scope is now checked before mapping. Recorded span
   metadata distinguishes exporter-header identity from resource identity.
8. The server display path could attach a familiar logo to an uncatalogued name,
   or match opaque IDs case-insensitively. Catalogue icon attribution now requires
   an exact identifier match; raw display formatting remains presentation only.

Observation IDs remain durable internal record IDs. The uniqueness tuple is
`tenant + raw normalized ID + harness + route + reported provider`.
Normalization trims surrounding whitespace and preserves case. A new endpoint
with an independent deployment namespace must have a distinct route key.
Reusing one route key for unrelated private endpoints cannot be disambiguated
from a bare model name; no resolver can recover information never reported.

## Resolution and evidence

Execution registration uses database lookups only, in this order:

1. Reviewed tenant observation, with provider/harness/route scope.
2. Exact serving-provider binding; otherwise an exact harness/route binding.
3. Compatible scoped alias, canonical key, then global alias.
4. Source-qualified external reference.
5. Durable unresolved observation, preserving the raw value.

When a provider is explicitly supplied, a native-provider match or an explicit
provider binding is required before assigning a global catalogue identity.
A model creator prefix alone cannot establish a serving provider. Existing
`modelProviderKey` / `gatewayProviderKey` callers still have legacy semantics;
these are not a complete endpoint attestation protocol.

Harness identity remains independent of model identity. Native adapters,
wrapper/process registration and bound observer credentials supply evidence;
MCP installation, a config file, or a model claiming its own identity does not
prove an active harness or model. Unknown harnesses can be recorded, while
native telemetry parsing still requires a supported adapter/version. Recording
an unknown identity does not imply support for decoding its telemetry.

Reviewed reconciliation fills only executions without a canonical model. It
never changes raw identifiers or replaces an already attributed execution.
Provider-qualified observations do not backfill historical execution rows:
those rows lack a separate original reported-provider column, so matching them
would risk changing another provider's run. Future observations in that exact
scope can use the reviewed mapping.

## Server-side discovery

Run the administrative maintenance command outside the execution write path:

```sh
pnpm --filter @876/projects-api ai-catalog:reconcile --limit=200 --enrich
```

For subsequent pages, pass `--starting-after=<nextCursor>`. Each output identifies
its own examined count and cursor. The command first reconciles existing exact
catalogue matches, then enriches remaining unresolved observations. It is
available for an operator scheduler; this change does not enable a hosted cron.

- models.dev: download the public catalogue once per batch and match exact
  reported provider plus model ID locally. Private identifiers are not sent.
- Vercel: for explicit Vercel provider hints, download its public model list and
  match the full creator/model ID. This does not infer an upstream serving
  provider or prove that a request used a particular endpoint.
- Hugging Face: only an explicit `huggingface` provider hint permits a Hub
  lookup. Accept `owner/repo` or `owner/repo@revision` and retain the returned
  commit SHA as registry enrichment. Never send arbitrary slash-shaped private
  identifiers to the Hub.

Results appear in the observation API's optional `enrichment` field, including
source, source model ID, display name, revision, check time and source failures.
They remain candidates: discovery does not create canonical records, aliases,
provider bindings, or rewrite historical runs. An unknown future model stays
usable and unresolved when catalogues lag or sources fail. Existing observation
resolution APIs provide the review step.

Requests use fixed public hosts, redirect rejection, timeouts, response-size
limits and batch caching. Failures do not prevent other applicable sources from
being tried. No arbitrary runtime endpoint is fetched, credentials are never
forwarded, and network calls occur outside database transactions.

The environment used for implementation could access the Vercel model list;
models.dev returned HTTP 403. Fixture tests verify success and source-failure
behavior independently. A catalogue being reachable is not required for runs.

## Migration and remaining boundaries

Deploy migration `20261022200000_model_observation_provider_identity` before the
new API. Existing observations inherit their last recorded provider hint; any
providers previously merged into that record cannot be reconstructed without
original execution evidence. No production migration is applied by this work.

A future execution schema can retain requested/response identity, endpoint
namespace, revisions/digests and evidence source as typed snapshot fields in
addition to event metadata. Authenticated wrappers/provider responses should
outrank agent-entered claims. Neither text-based self-identification nor public
catalogue matches should be promoted to verified artifact identity. Capability
and logo metadata belong to catalogue enrichment, independently of detection.
