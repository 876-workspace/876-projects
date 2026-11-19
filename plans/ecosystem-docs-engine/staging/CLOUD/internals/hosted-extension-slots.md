---
title: Hosted extension slots architecture
summary: Complete build-time slot contract across web, API, Prisma schema, SDK, and MCP for composing Projects Cloud onto Projects Community.
layer: internals
kind: architecture
sources:
  - src/app-host/extensions.tsx
  - src/app-host/extension-types.ts
  - src/app-host/extension-registry.ts
  - src/app-host/hosted-slots.ts
  - src/app-host/hosted-redirect.ts
  - apps/api/src/providers/hosted-compose.ts
  - apps/api/src/extensions/manifest.ts
  - apps/api/src/extensions/types.ts
  - apps/api/src/extensions/mount.ts
  - apps/api/src/extensions/portal-host.ts
  - apps/api/src/extensions/preference-definitions.ts
  - mcp/src/extensions/manifest.ts
  - scripts/hosted-substitution-rule.mjs
  - scripts/compose-prisma-schema.mjs
  - scripts/verify-extension-slots.mjs
  - packages/projects-hosted/src/extensions/entry.ts
  - packages/projects-hosted/src/extensions/api.ts
  - packages/projects-hosted/src/extensions/cloud-modules-api.ts
replaces:
  - /root/projects/876-projects/docs/architecture/projects-hosted-extensions.md
---

# Hosted extension slots architecture

Projects Cloud composes private modules onto Projects Community exclusively through 13 build-time substitution slots. One shared rule in `scripts/hosted-substitution-rule.mjs` governs both development loaders and production bundlers so dev and build behavior stay identical.

## Build-time slot inventory

| Slot | Contract | Community default | Build-time substitution |
| --- | --- | --- | --- |
| `pages` | `HostedPage` (`module`, `scope`, `title`, `requires`, lazy `load`, optional `redirects`) | `[]` | `PROJECTS_EXTENSIONS_ENTRY` replaces `src/app-host/extensions.tsx` |
| `navigation` | `NavGroupDefinition[]`; every `href` must target `/x/<module>` with a registered organization page | `[]` | Same web entry |
| `projectTabs` | `HostedProjectTab` (`module`, `label`, optional `segment`, `requires`, `overflow`) bound to a registered project page | `[]` | Same web entry |
| `uiLocations` | `hostedUiExtensions` for named locations `workspace-header-actions` and `settings-account` | `[]` | Same web entry |
| `providers` | `hostedProvidersInstalled` flag and `createHostedProviders()` factory implementing `@876/projects/providers` | `false` / throws | `PROJECTS_PROVIDERS_ENTRY` replaces `apps/api/src/providers/hosted-compose.ts` |
| `apiRouters` | `{ module, create(helpers) }` mounted at `/v1/organizations/:organizationId/x/<module>` behind `requireInternalKey` | `[]` | `PROJECTS_API_EXTENSIONS_ENTRY` replaces `apps/api/src/extensions/manifest.ts` |
| `publicRouters` | `{ module, create(helpers) }` mounted at `/portal/organizations/:organizationId/x/<module>` without `requireInternalKey` | `[]` | Same API entry |
| `guidanceSources` | `{ id, entries({ organizationId, channel }) }` labelled with `source`, never `mandatory` | `[]` | Same API entry |
| `preferenceDefinitions` | `PreferenceDefinition[]` merged via `allPreferenceDefinitions`; colliding keys throw at boot | `[]` | Same API entry |
| `jobs` | `{ id, schedule?, run({ now }) }` invoked via `POST /internal/extension-jobs/:jobId` behind `requireInternalKey` | `[]` | Same API entry |
| `schema` | Extension-owned `*.prisma` models/enums and `migrations/<timestamp>_<name>/` | None | `PROJECTS_SCHEMA_EXTENSIONS_DIR` composed by `scripts/compose-prisma-schema.mjs` |
| `sdkResources` | `registerExtensionResources({ name: factory })` from `@876/projects/extensions`, exposed as `client.extensions.<name>` | `{}` | Registered at load by the hosted entry module |
| `mcpTools` | `{ id, register(server, context) }` tool packs registered via `registerExtensionToolPacks` into the unified MCP `OperationRegistry` | `[]` | `PROJECTS_MCP_EXTENSIONS_ENTRY` replaces `mcp/src/extensions/manifest.ts` |

## Web routing, navigation, and redirects

Two reviewed catch-all segments mount all hosted pages:

- `src/app/(app)/x/[module]/[[...path]]/page.tsx` for organization-scoped pages.
- `src/app/(app)/projects/[projectId]/x/[module]/[[...path]]/page.tsx` for project-scoped pages.

Each route validates the module key via `findHostedPage`, returns `404` for unregistered or malformed keys, enforces `requireAppAccess` against the page's `requires`, and then lazily loads the page component. Navigation groups merge through `mergeNavigation`, throwing on colliding entry keys, and project tabs filter via `resolveHostedProjectTabs` using `navRequirementPasses`.

Server actions inside hosted pages cannot capture the request-scoped SDK client in a closure; Community exposes `registerHostedActionClient` on `src/app-host/extensions.tsx` (a no-op in Community, wired to the request-scoped session client in Cloud).

### Legacy URL redirect allow-list

`validateHostedSlots` validates all slots at module load and permits `HostedPage.redirects` only for entries listed in `HOSTED_REDIRECT_SOURCES` (`src/app-host/extension-registry.ts`):

| Legacy path | Required scope | Required module |
| --- | --- | --- |
| `/time` | `organization` | `time-tracking` |
| `/time/approvals` | `organization` | `time-tracking` |
| `/projects/:id/time` | `project` | `time-tracking` |
| `/projects/:id/finance` | `project` | `project-finance` |
| `/reports/budget-variance` | `organization` | `project-finance` |

Legacy routes call `redirectToHostedPage` (`src/app-host/hosted-redirect.ts`) before access checks while preserving the query string. In Community builds, no hosted pages are registered, so redirects resolve to `undefined`.

## API router helpers and Cloud modules

`mountApiExtensions` (`apps/api/src/extensions/mount.ts`) validates every router module key and job ID with `assertExtensionModuleKey` (`^[a-z][a-z0-9-]{1,39}$`) and rejects duplicates before mounting. Each router factory receives `ExtensionRouterHelpers`:

{% attribute name="requireInternalKey" type="RequestHandler" required=true %}
Internal authentication middleware already applied to every `apiRouters` mount and to `POST /internal/extension-jobs/:jobId`.
{% /attribute %}

{% attribute name="authorizeProjectsScope" type="function" required=true %}
Verifies a Projects service scope on the authenticated request.
{% /attribute %}

{% attribute name="requireModules" type="function" required=true %}
Middleware requiring the organization to have every named commercial module enabled and entitled.
{% /attribute %}

{% attribute name="createRouter" type="() => Router" required=true %}
Creates an Express router with `mergeParams: true` so extensions read `:organizationId` without bundling their own Express copy.
{% /attribute %}

{% attribute name="portalHost" type="PortalHost" required=true %}
Typed port implemented in `apps/api/src/extensions/portal-host.ts` over Community services (issues, goals, comments, discussions, attachment links, activity, notifications) for the hosted Client Portal.
{% /attribute %}

In Projects Cloud (`packages/projects-hosted/src/extensions/api.ts`), the hosted manifest mounts:

- **Authenticated `apiRouters`:** Time Tracking, Project Finance, Customers, and Delivery Library (`standaloneCloudApiRouters`).
- **Public `publicRouters`:** Customers portal and Client Portal (`standalonePublicRouters`; Client Portal requires `PROJECTS_PORTAL_AUTHOR_USER_ID`).
- **Guidance sources:** `createDeliveryLibraryGuidanceSource()` and `createCustomersGuidanceSource()`.

## Extension-owned Prisma schema composition

When `PROJECTS_SCHEMA_EXTENSIONS_DIR` is set, `scripts/compose-prisma-schema.mjs` copies Community's `apps/api/prisma/schema` and `apps/api/prisma/migrations` alongside the extension directory into the gitignored `apps/api/prisma/.composed/` directory targeted by `apps/api/prisma.config.ts`. Community schema files are never modified.

Composition fails if any extension file contains `generator` or `datasource` blocks, collides on model/enum/table names with Community, references a Community model in any field (cross-boundary relations are forbidden), or includes invalid, colliding, or empty migrations.

## Verification harnesses

- `pnpm verify:extension-slots` (`scripts/verify-extension-slots.mjs`) exercises every slot with and without the fixture in `scripts/fixtures/hosted-extension/` (use `--web-build` to include Next.js builds and `--skip-db` to skip the throwaway database migration check).
- `scripts/verify-hosted-composition.mjs` confirms the hosted UI marker (`PROJECTS-HOSTED-HEADER-MARKER`) appears only in hosted builds.
- `scripts/verify-hosted-provider-composition.mjs` confirms hosted provider substitution works only when `PROJECTS_PROVIDERS_ENTRY` is supplied.

{% used-by targets=["concept:CLOUD/hosted-extensions-and-feature-promotion", "guide:PROJ/editions-feature-map"] %}
- Projects Cloud build and dev composition (`packages/projects-hosted/src/extensions/`).
- Community edition isolation verification (`scripts/verify-extension-slots.mjs`).
{% /used-by %}

{% source path="src/app-host/extensions.tsx" symbol="hostedPages" role="owner" /%}
{% source path="src/app-host/extension-registry.ts" symbol="validateHostedSlots" role="enforcer" /%}
{% source path="apps/api/src/extensions/manifest.ts" symbol="apiExtensions" role="owner" /%}
{% source path="apps/api/src/extensions/mount.ts" symbol="mountApiExtensions" role="enforcer" /%}
{% source path="apps/api/src/extensions/preference-definitions.ts" symbol="allPreferenceDefinitions" role="enforcer" /%}
{% source path="apps/api/src/providers/hosted-compose.ts" symbol="createHostedProviders" role="owner" /%}
{% source path="mcp/src/extensions/manifest.ts" symbol="mcpExtensions" role="owner" /%}
{% source path="scripts/compose-prisma-schema.mjs" role="enforcer" /%}
{% source path="packages/projects-hosted/src/extensions/api.ts" symbol="apiExtensions" role="caller" /%}
{% source path="packages/projects-hosted/src/extensions/entry.ts" symbol="hostedPages" role="caller" /%}
