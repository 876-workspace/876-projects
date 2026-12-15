# Capability keys come from the registry

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Decision

`providerCapabilityKeys()` (`apps/api/src/providers/capabilities.ts`, signature from the modules plan D06) returns, for each selected key: the key itself, plus `<key>.<flag>` for each `true` boolean in the created provider's `capabilities` object if it has one, except `time`, which contributes only when `enabled` is true. Results are computed once after `initializeProviders()` and cached until the next initialization.

## Consequences

A provider package advertises capabilities through its contract's typed `capabilities` object; modules and optional sections follow them with no public code naming the package.
