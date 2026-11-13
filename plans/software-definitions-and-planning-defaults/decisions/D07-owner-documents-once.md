---
id: D07
status: accepted
date: 2026-11-13
---

# D07: Shared software is documented once, by its owner, and related to across Projects

## Context

The Software map is per Project (`SoftwareEntity.projectId`). `relate` in `apps/api/src/modules/software/software.service.ts` loads both entities with the same `projectId`, so a relation cannot leave a Project. The 876 organization has one Project per product (`INV`, `CONS`, `PROJ`, `CLOUD`), and the monorepo plan states "services define, products compose, Console federates" (its D13): Invoice's features depend on Billing's resources, metrics and reports, which Invoice does not own. The same holds for any organization where one team's algorithm serves another team's product.

## Decision

- A Software Entity is documented in the Project that owns it. Other Projects never copy it.
- A relation may point to an entity in another Project of the same tenant. `SoftwareRelationInput` gains an optional `toProject` (Project ID or key). The caller must be able to read that Project; otherwise the call fails with `projects/software-relation-forbidden`.
- The relation is stored as today (`SoftwareEntityRelation` has `tenantId`, `fromEntityId`, `toEntityId` and no project column). No schema change.
- Reading an entity lists cross-Project relations with the other Project's key and name. A reader who cannot read the other Project sees the relation type and "In another project", not the entity's name or summary.
- `integration` stays for systems outside the organization.
- Decisions, links and source bindings stay inside their Project.

## Why

It is the documentation form of the ownership rule the monorepo already enforces in code: one definition, one owner, consumers reference it.

## Rejected

- A stub Integration in the consumer Project for each shared entity: it duplicates names and summaries that then go stale.
- One Project for the whole monorepo: the organization already tracks work per product, and access is per Project.
- Tenant-wide entities with no Project: authorization, docs navigation and Decisions are all Project-scoped.
