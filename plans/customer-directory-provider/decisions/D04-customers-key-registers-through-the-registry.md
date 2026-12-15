# The customers key registers through the provider registry

Status: accepted (revised 2026-12-15; replaces "The customers key joins the current provider registry now")

## Context

The provider registry plan (`plans/provider-registry/`, D01 and D02) replaces the fixed `876 | local` registry with descriptors registered by id. Its contracts are now agreed, so Customers builds on them instead of the fixed registry.

## Decision

`customers` becomes a `ProviderKey`: `ProjectsProviders` gains `customers: CustomersProvider`, the selector is `CUSTOMERS_PROVIDER`, the built-in package registers `{ key: 'customers', id: 'local' }`, and the private package registers `{ key: 'customers', id: '876' }` in Phase 4. The `providers` facade gains a `customers` getter. Capability keys follow registry D04: `customers` plus `customers.write`, `customers.archive`, `customers.contacts` and `customers.search` for each true flag.

## Consequences

Phase 2 starts only after provider registry Phase 1 has merged into its integration branch. If the registry has not reached main yet, Phase 2 branches from `feat/provider-registry` and the orchestrator rebases it when the registry merges.
