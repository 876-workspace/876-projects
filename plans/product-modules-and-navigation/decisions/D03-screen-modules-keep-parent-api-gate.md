# Split-out modules gate screens; machine and service routes keep the parent gate

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Context

The API routes behind fleet, accounts, usage and the AI catalog (`apps/api/src/modules/delivery/delivery.routes.ts:120-140`, `:656-671`, `apps/api/src/modules/ai-catalog/`) are called by the eight76 daemon, the MCP server and the CLI, not only by the web pages.

## Decision

`fleet`, `ai-usage`, `ai-catalog` and `code` gate web pages, navigation, tabs, tiles and the usage ring. API routes keep `requireModules('delivery')` or `requireModules('integrations')`. The one exception is the usage summary route used only by the ring and dashboard tile (`/delivery/usage/summary`): it stays on `delivery` too, and the web simply does not call it when `ai-usage` is off.

## Rationale

Turning a screen off must never break agent infrastructure that reports into the organization. Authorization is still enforced at the API by the parent module and the existing permissions.

## Alternatives considered

- Gate every route by the new key: breaks eight76 fleet reporting and model resolution for organizations that hide the screens.

## Consequences

A disabled screen module is a presentation choice, documented as such in Phase 5. If a later Goal needs to forbid the data itself, it adds a separate permission.
