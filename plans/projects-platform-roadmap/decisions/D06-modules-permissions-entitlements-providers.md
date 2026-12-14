# Modules, permissions, entitlements and providers are separate concepts

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

A module is a user-facing capability; a permission says whether a person may do something; an entitlement says whether an organization may use a module; a provider is the implementation. A module is available only when enabled, entitled, its required provider capabilities exist and the viewer has permission. Entitlements are per domain: managing customers never requires an Invoice or Billing entitlement.

## Consequences

Navigation, command search, API guards and background jobs all read one resolved module state.
