---
title: Runtime flight-recorder integrity and artifact retention
summary: Transport-authenticated observer credentials, incarnation isolation, append-only runtime events, deletion policies, and daily capture artifact expiration.
layer: internals
kind: architecture
sources:
  - apps/api/src/modules/runtime/runtime.observer-auth.ts
  - apps/api/src/modules/runtime/runtime.observer.service.ts
  - apps/api/src/modules/runtime/runtime.binding.service.ts
  - apps/api/src/modules/runtime/runtime.ingest.service.ts
  - apps/api/src/modules/runtime/runtime.projection.service.ts
  - apps/api/src/modules/runtime/runtime.rollup.service.ts
  - apps/api/src/modules/agent-capture/agent-capture.retention-service.ts
replaces:
  - /root/projects/876-projects/docs/architecture/projects-runtime-retention.md
---

# Runtime flight-recorder integrity and artifact retention

876 Projects separates its append-only **runtime event flight recorder** (`apps/api/src/modules/runtime/`) from **captured private artifact byte storage** (`apps/api/src/modules/agent-capture/`). Runtime events provide durable observability and never satisfy semantic completion or verification gates.

## Observer transport authentication and incarnation isolation

- **Transport-authenticated ingestion:** Runtime events authenticate with hashed, short-lived, revocable bearer observer credentials restricted to one observer's native session and harness (`apps/api/src/modules/runtime/runtime.observer-auth.ts`). `transportAuthVersion` names the transport contract only; no per-event cryptographic signature is claimed.
- **Session and incarnation identity:** Native session identity is `(tenant, harnessKey, externalSessionId)`, with `adapterInstanceId` identifying each runtime incarnation (unreported adapter IDs receive a fresh server-generated ID). Binding generations distinguish ownership intervals, and source IDs deduplicate strictly within their observer.
- **Atomic replacement:** Registering a replacement incarnation atomically stops its predecessor and revokes predecessor credentials. Different harnesses stay strictly isolated.
- **Launcher session-ID discipline:** Direct new Claude launches pass a known UUID via `--session-id`; resume/continue flows and wrappers without a known session ID emit a telemetry warning and never receive credentials for a fabricated session. Codex telemetry configuration stays host-owned.

## Append-only guarantees and deletion policies

Through the runtime API (`runtime.ingest.service.ts`), source identity, event kind, source timestamps, scrubbed attributes, and credential provenance cannot be overwritten; repeated ingestion returns the stored event. Later claims may attach an unbound event to an Execution without altering observed evidence. Turns, items, projections, and rollups (`runtime.projection.service.ts`, `runtime.rollup.service.ts`) are derived mutable diagnostics and never prove semantic task completion.

Runtime event history has **no automatic age-based purge** — it is retained until explicit tenant erasure:

| Relationship | Deletion policy |
| --- | --- |
| Tenant → runtime rows | Tenant erasure cascades owned runtime data (purging dependent runtime history and credentials before observers where restrictive FKs require ordering) |
| Observer → credentials, bindings, events | Hard deletion restricted; stop and revoke observers instead (no observer deletion endpoint is exposed) |
| Credential → events | Retained opaque ID; revoking a credential never deletes events |
| Binding → events | Retained opaque ID; ending a binding never deletes events |
| Execution → turns, items, projection | Opaque reference; Execution lifecycle never deletes history |
| Run / Task / Execution → rollups | Opaque references; rollups are recomputable diagnostics |
| Item → model call | Cascades derived call metadata when an item is explicitly purged |

UI surfaces tolerate retained IDs whose semantic records no longer exist, and Delivery bounds rendered raw tool/model entries to a 100-entry cursor window with deduplicated turn metadata.

## Private artifact byte retention (`agent-capture`)

Separately from the runtime event ledger, `expireAgentArtifacts` (`apps/api/src/modules/agent-capture/agent-capture.retention-service.ts`) runs on the internal daily retention cron (processing up to `RETENTION_BATCH_LIMIT = 500` items per batch, never callable by model-facing tools). It deletes expired private transcript and trace **file bytes** from Storage according to each Project's retention policy while preserving Projects metadata rows for audit.

{% used-by targets=["workflow:PROJ/delivery-lifecycle", "architecture:PROJ/agent-delegation-architecture"] %}
- Runtime ingestion and timeline endpoints (`apps/api/src/modules/runtime/runtime.routes.ts`).
- Internal capture retention cron (`apps/api/src/modules/agent-capture/agent-capture.internal-routes.ts`).
{% /used-by %}

{% source path="apps/api/src/modules/runtime/runtime.observer-auth.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/runtime/runtime.observer.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/runtime/runtime.ingest.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/runtime/runtime.projection.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/agent-capture/agent-capture.retention-service.ts" symbol="expireAgentArtifacts" role="owner" /%}
