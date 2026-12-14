# The customers key joins the current provider registry now

Status: accepted (proposed; owner 2026-12-14)

## Context

The generic provider registry is a separate Goal and not started.

## Decision

Add `customers` to the existing fixed registry: `ProviderKey` and `selectors` (`CUSTOMERS_PROVIDER`) in `apps/api/src/configuration/providers.ts`, `locals()` and the facade in `apps/api/src/providers/index.ts`, and the hosted loader's capability list. Default `local`; the `876` profile selects `876`. The registry Goal later generalises it with every other key.

## Consequences

One more key moves when the registry changes; the contract itself does not.
