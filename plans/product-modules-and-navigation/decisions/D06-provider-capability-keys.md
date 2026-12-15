# Provider capability keys for module resolution

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Context

Modules such as Time tracking depend on a provider that may be disabled (`TimeProvider.enabled`, `sdk/src/types/providers.ts:271`). The roadmap standard (platform plan D06, D07) says a module is available only when its provider capabilities exist.

## Decision

Capabilities are flat string keys. A selected provider contributes its key (`identity`, `storage`, `billing`, `work`, `time`, …) and one `<key>.<capability>` per true flag in its typed `capabilities` object (for example `billing.projections`). The time provider contributes `time` only when `enabled` is true.

Phase 1 adds `providerCapabilityKeys(): Promise<string[]>` in `apps/api/src/providers/capabilities.ts`, computed from the current `providers` facade. The provider registry plan later reimplements this function from registered descriptors; its signature does not change.

## Rationale

Strings keep module definitions in the public SDK independent of provider types and work for any registered provider.

## Alternatives considered

- Module definitions import provider types: couples the catalog to the API.

## Consequences

Only `time-tracking` uses `requiresCapabilities` in this plan. The Customers plan adds `requiresCapabilities: ['customers']` to `customers` once its provider exists.
