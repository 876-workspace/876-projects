# AI plans are shared reference data, with organization-private plans allowed

## Context

`AiPlan` (`apps/api/prisma/schema/delivery.prisma`) is per tenant: each organization creates its own "Claude Max" row. `Subscription` (per account, per tenant) points at a plan and records what is actually paid. models.dev does not hold subscription plans. Plan prices and limits change a few times a year.

## Decision

- `AiPlan.tenantId` becomes nullable. A null tenant means a shared plan, visible to every organization. A tenant plan is private to that organization (enterprise contracts, regional pricing).
- Shared plans come from a code seed, `sdk/src/ai-catalog/seed/plans.ts`, applied by `pnpm ai-catalog:seed`, with `sourceUrl` and `checkedAt` on each plan. Covered at first: Claude Pro, Max 5x and Max 20x; ChatGPT Plus and Pro; Google AI Pro and Ultra; GitHub Copilot Pro and Pro+; Cursor Pro and Ultra; OpenRouter credits. Values are researched and dated by the Phase 8 worker; anything not confirmed from the vendor's own page is left null with a note.
- New table `AiPlanModelFamily`: `planId`, `familyKey`, `notes`: which model families a plan includes.
- `Subscription` keeps its tenant scope and its own price. Its relation to `AiPlan` changes from `[tenantId, planId]` to `planId` alone.
- Tenants can no longer edit shared plans. The existing plan endpoints (`delivery.plan-catalog-controller.ts`) list shared plus own plans and create, update and retire only own plans.

## Rationale

Every organization means the same thing by "Claude Max 20x"; a shared row makes cross-organization reports possible and saves each organization from entering it.

## Alternatives considered

- Keep per-tenant plans only: duplicates and inconsistent names.
- Shared only: blocks enterprise contracts.

## Consequences

Phase 8, including a data migration: tenant plans whose `key` matches a seeded shared plan's `providerKey` and `key` have their subscriptions repointed to the shared plan and are then deleted.
