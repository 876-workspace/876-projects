---
id: D18
status: proposed
date: 2026-11-15
---

# D18: `@876/ui` must not import domain SDKs

## Context

`@876/ui` depends on `@876/crm`, `@876/time`, `@876/work`, `@876/communications`, `@876/account` and `@876/telemetry`.
Every app that wants a button therefore depends on four domains, and a domain release marks every app affected.

## Decision (proposed; confirm with Phase 01's evidence)

Domain UI moves to each domain's package (`@876/crm/ui`, `@876/work/ui`, …) or to the product that uses it. `@876/ui`
keeps primitives, layout and theming, and depends on `@876/core` at most. An Issue in the UI Project tracks it; it is
not part of this implementation.
