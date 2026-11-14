---
id: D03
status: accepted
date: 2026-11-13
---

# D03: "Module" means code; a product module is a Product Area

## Context

"Module" has four meanings in the two repositories:

| Meaning | Where |
| ------- | ----- |
| A code boundary | Software kind `module`; page kind `module` (this repository) |
| A part of a product an organization can switch on or buy | `BILLING_RUNTIME_MODULE_KEYS` in `packages/billing/src/modules.ts`; the `modules` of a statistics manifest (monorepo D15); `ProjectModuleState` in `sdk/src/types/modules.ts` (Projects' own switches) |
| A coarse settings grouping | `INVOICE_MODULES` (monorepo) |
| The fallback when nothing else fits | `entityShapeForUnit` default; `ROOT_DEFAULTS.package` and `.sdk` in `software.seed.ts` |

The monorepo plan `product-sdks-and-operator-scope` makes the second meaning load-bearing: a product's statistics manifest must list every runtime module, and a test fails otherwise. Rechecked against its merged default branch `f603997315b48f1ce41c5f3849d1e788162e2369` on 2026-11-14: Invoice's manifest covers `BILLING_RUNTIME_MODULE_KEYS` plus `requests`. Labels and descriptions come from `BILLING_MODULES`, with `INVOICE_MODULES` supplying the additional `requests` entry; the settings list alone is not the runtime vocabulary (monorepo D15).

## Decision

- On the Software map, the kind `module` is labelled **Code Module** and means a code boundary only.
- A product module is a **Product Area** (kind `area`). Its catalog key is stored in `attributes.moduleKey`, its evidence source is `repository`, and its key is `<application key>-<module key>`.
- When an application declares a module catalog, its Product Areas are exactly the catalog's modules. Agents do not invent further areas for that application. Without a catalog, areas are inferred from navigation and behaviour as today.
- The stored keys `module` and `area` do not change. Docs unit keys start with the page kind (`module:container/name`, `docsUnitInputSchema` in `sdk/src/types/docs-units.ts`), so renaming the key would rewrite every unit key.
- The settings grouping is not on the map.
- `module` is never a fallback (D04, D05).

## Why

One stored kind per meaning, with the commercial meaning attached to the level of the map that people navigate by. The catalog is evidence a folder name can never give.

## Rejected

- A new kind `product-module`: it would sit at the same level as `area` and split one concept by how it was discovered.
- Renaming the key `module` to `code-module`: clean, but it changes every `module:` unit key and every stored row for a label problem.
- Mapping product modules to Subsystems: a product module is what a customer sees and buys; a Subsystem is an architectural owner. Invoice's `payments` module and Billing's payments subsystem are different things owned by different products.
