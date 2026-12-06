# Hourly server sync with a bundled first-start snapshot

## Context

The owner asked whether models should be hard-coded, bundled as a dependency or synced from a server, with long-term maintenance as the deciding factor. The npm package `@opencode-ai/models` (0.0.156, MIT, 8.4 MB unpacked) ships a typed client and a `./snapshot` export of the same stable catalogue. It declares a peer dependency on `effect@4.0.0-beta.83`, and a pinned version only changes when we bump it.

## Decision

- **Runtime:** the API fetches `https://models.dev/catalog.json` with `If-None-Match` from a scheduled job every hour (`/internal/ai-catalog/sync`, D15). A `304` ends the run. A `200` is parsed with our own Zod schema, applied in one transaction and recorded as an `AiCatalogSyncRun`. The ETag and a SHA-256 of the body are stored on the `AiCatalogSource` row.
- **Bootstrap and offline:** `pnpm ai-catalog:snapshot` downloads the same file, keeps only the fields we map, and writes `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz`. The sync uses the snapshot only when the catalogue has never synced from models.dev and the network fetch fails. Tests use small hand-made fixtures, not the snapshot.
- **No dependency** on `@opencode-ai/models`.
- The snapshot is refreshed as a release step, not on a schedule. It only has to be good enough for a first start without network.

## Rationale

Freshness comes from the hourly sync, not from a package version, so a dependency would add a beta peer and 8 MB for data we fetch anyway. Our own schema means an upstream field change fails one validation with a clear error rather than a type error deep inside a dependency. A trimmed, compressed snapshot is smaller and contains only what we read.

## Alternatives considered

- `@opencode-ai/models` as a dependency: rejected for the reasons above. Its type definitions can be read when writing our Zod schema.
- No snapshot at all: a self-hosted installation without outbound network would start with only harness data.
- The experimental v2 API (`/experimental/v2.0/`): richer pricing (service-tier multipliers) and per-provider hashes, but marked experimental. The stable `catalog.json` already carries effort levels and fast-mode prices. v2 is a later source (D13).

## Consequences

Upstream schema changes surface as failed sync runs with per-entity error counts, visible on the catalog administration page (Phase 13). A failed run never removes data.
