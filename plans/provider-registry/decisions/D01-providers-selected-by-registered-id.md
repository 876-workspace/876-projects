# Providers are selected by registered id

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Context

`ProviderKind` is `'876' | 'local'`, plus `s3` and `disk` for storage. Adding a provider means editing the public parser.

## Decision

Each provider key (`identity`, `entitlements`, `flags`, `storage`, `billing`, `work`, `time`, `runtimeFeatures`, `preferencePolicy`, and later `customers`) is served by a descriptor with a string `id`. Selection:

| Source | Meaning |
| --- | --- |
| `<KEY>_PROVIDER` (for example `STORAGE_PROVIDER=s3`) | id for that key |
| `PROJECTS_PROVIDERS` | default id for every key without its own variable |
| neither | `local` |

`ENTITLEMENTS_PROVIDER` still defaults to `IDENTITY_PROVIDER` before `PROJECTS_PROVIDERS` (today's rule). The `disk` alias is removed (pre-launch, no aliases). An id with no registered descriptor for that key stops startup with `ProviderConfigurationError` listing the registered ids for the key. There is no fallback to `local`.

Built-in ids: `local` for every key, `s3` for storage.

## Alternatives considered

- Keep `876` as a known kind and add others beside it: the public code would still name the private provider.

## Consequences

`ProviderSelections` becomes `Readonly<Record<ProviderKey, string>>`. Code that compares a selection with `'876'` is rewritten in Phase 3.
