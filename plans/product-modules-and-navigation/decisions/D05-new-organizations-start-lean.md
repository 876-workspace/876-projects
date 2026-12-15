# New organizations start lean; existing organizations keep their modules

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Context

Changing `enabledByDefault` to `false` turns a module off for every organization without an override row, including the owner's organization. `projects_organization_modules` stores only rows that differ from the default (`module-state.repository.ts:15-18`).

## Decision

Phase 3's migration inserts `is_enabled = true` for every existing tenant and every module whose default changes to off (`fleet`, `ai-usage`, `ai-catalog`, `code`, `delivery-library`, `client-portal`, `project-finance`), with `ON CONFLICT (tenant_id, module) DO NOTHING` so an explicit off stays off. Tenants created after the migration start with the new defaults.

## Rationale

The point is a focused first experience, not removing screens people already use.

## Alternatives considered

- Leave defaults on and switch off only for new tenants at provisioning time: puts module defaults in two places.

## Consequences

Dev and production share the same database, so the migration runs against production data when applied; it only inserts rows. Existing administrators can turn the advanced modules off in Settings → Modules.
