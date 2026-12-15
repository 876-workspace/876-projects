# Advanced features become their own modules, entitled with their parent

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Context

Fleet, the fleet usage dashboard, the AI catalog and routing pages, and agent reporting are all part of `delivery`; the project Code tab has no module. They cannot be turned off without turning off Runs.

## Decision

Add four modules. Each is entitled by its parent's entitlement, so no plan, Core grant or local entitlement row changes:

| Key | Label | Tier | Default | Depends on | Entitled with | Covers |
| --- | --- | --- | --- | --- | --- | --- |
| `fleet` | Fleet | advanced | off | `delivery` | `delivery` | `/fleet`, `/fleet/queue`, the Fleet navigation entry |
| `ai-usage` | AI usage | advanced | off | `delivery` | `delivery` | `/fleet/usage`, `/reports/ai-delivery`, the usage ring, the `ai-usage` insight tile |
| `ai-catalog` | AI catalog and routing | advanced | off | `delivery` | `delivery` | `/runs/ai-catalog/**` |
| `code` | Code | advanced | off | `integrations` | `integrations` | the project Code tab (`/projects/[projectId]/code`) |

Existing modules get these tiers and defaults:

| Key | Tier | Default | Depends on |
| --- | --- | --- | --- |
| `projects`, `issues` | core | on | none |
| `teams`, `goals`, `cycles`, `calendar`, `reports`, `documentation`, `automation`, `integrations`, `custom-data` | standard | on | none |
| `delivery` | standard | on | none |
| `customers` | standard | on | none |
| `time-tracking` | standard | on | none; requires capability `time` (D06) |
| `delivery-library` | advanced | off | `customers` |
| `client-portal` | advanced | off | `customers` |
| `project-finance` | advanced | off | none |

Resolution: `entitled = entitled.includes(key) || (entitledWith !== undefined && entitled.includes(entitledWith))`.

## Rationale

The owner's list for "off by default" (PROJ-824: fleet board, usage dashboards, git diffs, agent routing, delivery library, client portal, project finance) needs a module per item. Bundling the entitlement avoids any change to how plans grant modules.

## Alternatives considered

- Feature flags instead of modules: flags are per rollout, not an organization setting, and are invisible in Settings → Modules.
- Separate entitlements: would need new Core grants and plan changes for no commercial reason.

## Consequences

Phase 4 declares the four keys as `bundled` in the 876 repository's `packages/projects-hosted/src/modules.ts`, otherwise the hosted package fails closed.
