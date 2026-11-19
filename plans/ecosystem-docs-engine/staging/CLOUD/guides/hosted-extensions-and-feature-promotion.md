---
title: Hosted extensions and feature promotion
summary: How Projects Cloud extends Projects Community at build time through named slots without runtime plugins or product forks.
layer: guides
kind: concept
sources:
  - src/app-host/extensions.tsx
  - src/app-host/extension-registry.ts
  - apps/api/src/providers/hosted-compose.ts
  - apps/api/src/extensions/manifest.ts
  - apps/api/src/extensions/mount.ts
  - mcp/src/extensions/manifest.ts
  - packages/projects-hosted/src/extensions/entry.ts
  - packages/projects-hosted/src/extensions/api.ts
replaces:
  - /root/projects/876-projects/docs/architecture/projects-hosted-extensions.md
---

# Hosted extensions and feature promotion

Projects Cloud adds hosted capabilities on top of Projects Community using reviewed, build-time extension seams. Both distributions build from the same canonical Community codebase; there is no runtime route injection, plugin marketplace, or arbitrary UI composition.

## Definition

Every hosted extension point ships with an empty Community default and a single build-time substitution point:

- **UI extension slots:** Named web slots supply pages under the hosted namespace, navigation groups, project tabs, and specific header or account UI locations.
- **Provider composition:** Hosted builds substitute the public provider contracts with 876-hosted implementations for identity, entitlements, flags, storage, billing, work, time, runtime features, and preference policy. Community builds bundle no hosted providers and reject selecting the hosted provider mode at startup.
- **API, schema, SDK, and MCP slots:** Hosted builds mount extra organization API routers, public client-facing routers, guidance sources, preference definitions, scheduled jobs, extension-owned database schemas, SDK resources, and MCP tool packs.
- **Zero runtime discovery:** Substitution happens identically during local development and production builds. Nothing is discovered or loaded dynamically at runtime.

## Invariants

- **Community stays self-contained:** Application source in the Community repository never imports or references private hosted modules.
- **Fail fast at build or boot:** Slot registries validate module keys, uniqueness, navigation targets, project tab bindings, and redirect allow-lists when loaded. Malformed hosted definitions fail the build or startup instead of breaking individual requests.
- **Isolated extension schemas:** Extension database models and migrations live in extension-owned tables only. Extensions cannot redefine generator or datasource blocks, collide with Community table names, or declare foreign-key relations to Community tables.
- **No cross-service joins:** Console authorizes operators locally, and Projects enforces organization scope and records its own activity events.
- **Single security baseline:** Feature lag between Cloud and Community is a release decision, never a second product fork. Shared security and correctness fixes ship to both without waiting for feature promotion.

## Relationships

Before any hosted feature ships, maintainers record five governance facts:

| Requirement | What must be recorded |
| --- | --- |
| Owner and product dependency | Owning team and the pinned public Community release |
| Permissions and module | Enforced permissions and commercial module key (never adding a permission or module without enforcing code) |
| Service scopes and auth boundary | Operator, service, or worker scopes and which service enforces each boundary |
| Schema ownership | Extension-owned tables and migrations while shared domain migrations stay in Community |
| Promotion intent | Whether the feature is hosted-only or hosted-first |

## Examples

### Promoting a hosted-first feature to Community

When a hosted-first capability is ready for Projects Community:

1. Move the generic implementation into the canonical Projects repository.
2. Upgrade the hosted distribution to that Community release.
3. Migrate any extension-owned data explicitly with a reviewed migration.
4. Delete the private extension implementation.
5. Record the supported package range and deployed build revision.

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/extensions" %}
Community exports empty slot manifests in `src/app-host/extensions.tsx`, `apps/api/src/extensions/manifest.ts`, `apps/api/src/providers/hosted-compose.ts`, and `mcp/src/extensions/manifest.ts`. Projects Cloud substitutes these modules at build and dev time via `PROJECTS_EXTENSIONS_ENTRY`, `PROJECTS_API_EXTENSIONS_ENTRY`, `PROJECTS_PROVIDERS_ENTRY`, `PROJECTS_MCP_EXTENSIONS_ENTRY`, and `PROJECTS_SCHEMA_EXTENSIONS_DIR`.

{% source path="src/app-host/extensions.tsx" symbol="HostedExtensions" role="owner" /%}
{% source path="src/app-host/extension-registry.ts" symbol="validateHostedSlots" role="enforcer" /%}
{% source path="apps/api/src/providers/hosted-compose.ts" symbol="createHostedProviders" role="owner" /%}
{% source path="apps/api/src/extensions/mount.ts" symbol="mountApiExtensions" role="enforcer" /%}
{% decision id="ADR-035" plan="projects-editions" status="accepted" summary="Projects editions: Community and Cloud build-time slot boundaries" /%}
{% /under-the-hood %}
