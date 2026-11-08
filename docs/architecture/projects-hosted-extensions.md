# Hosted extensions and feature promotion

Status: accepted implementation direction, 2026-11-03. Tracking PROJ-152 (M7).

> **Amended by [035 — Projects editions](035-projects-editions.md) (2026-11-07).** In addition to the two UI locations below, named build-time slots exist for pages, navigation, project tabs, API routers, extension-owned schema and migrations, SDK resources, MCP tools, guidance sources and jobs. Every slot is substituted at build time and in development. Runtime injection and a plugin marketplace remain excluded.

## Extension model

Private 876 features extend the canonical product only through reviewed,
named seams. There is no runtime route injection, plugin marketplace or
arbitrary UI composition.

### Named UI extension locations

| Location                   | Mount                     | Compiled at |
| -------------------------- | ------------------------- | ----------- |
| `workspace-header-actions` | Shell header account area | build time  |
| `settings-account`         | Reserved; no consumer yet | build time  |

The public build compiles `src/app-host/extensions.tsx` (empty). A hosted
distribution sets `PROJECTS_EXTENSIONS_ENTRY` to a private module exporting the
same shape; next.config.ts substitutes it after module resolution. The private
module is never referenced by application source. Proof:
`scripts/verify-hosted-composition.mjs` builds both compositions and asserts
the private marker exists only in the hosted build.

### Provider composition

Hosted providers implement the public provider contracts
(`@876/projects/providers`) and are substituted at API build time through
`PROJECTS_PROVIDERS_ENTRY` (`apps/api/tsup.config.ts`). The entry exports the
`hostedProvidersInstalled = true` flag and the lazy `createHostedProviders()` factory. The Community default bundles no providers: the factory throws and selecting `876` is rejected at startup. Proof:
`scripts/verify-hosted-provider-composition.mjs`.

## Named build-time slots (implemented)

Each slot has an empty Community default and a single substitution point. A
hosted distribution points one environment variable per package at a private
module exporting the same shape. Substitution happens at build time and in
development with one shared rule (`scripts/hosted-substitution-rule.mjs`), so
dev and build agree. Nothing is discovered or loaded at runtime.

| Slot | Contract | Default | Substitution |
| --- | --- | --- | --- |
| `pages` | `HostedPage` in `src/app-host/extension-types.ts`: module key, scope, title, `requires`, lazy `load` | `[]` | `PROJECTS_EXTENSIONS_ENTRY` replaces `src/app-host/extensions.tsx` |
| `navigation` | `NavGroupDefinition[]`; every `href` must be `/x/<module>` with a registered organization page | `[]` | same entry |
| `projectTabs` | `HostedProjectTab`: module with a registered project page, label, optional segment, `requires` | `[]` | same entry |
| `uiLocations` | `hostedUiExtensions` (the two named locations) | `[]` | same entry |
| `apiRouters` | `{ module, create(helpers) }` mounted at `/v1/organizations/:organizationId/x/<module>` behind `requireInternalKey` | `[]` | `PROJECTS_API_EXTENSIONS_ENTRY` replaces `apps/api/src/extensions/manifest.ts` |
| `publicRouters` | same shape, mounted at `/portal/organizations/:organizationId/x/<module>` without the internal-key guard; the router brings its own authentication | `[]` | same entry |
| `guidanceSources` | `{ id, entries(ctx) }`; entries are labelled with `source` and capped at `recommended` | `[]` | same entry |
| `jobs` | `{ id, schedule?, run }` run through `POST /internal/extension-jobs/:jobId` behind `requireInternalKey` | `[]` | same entry |
| `schema` | extension-owned `*.prisma` files and `migrations/<timestamp>_<name>/` in a directory | none | `PROJECTS_SCHEMA_EXTENSIONS_DIR` read by `apps/api/prisma.config.ts` |
| `sdkResources` | `registerExtensionResources({ name: factory })` from `@876/projects/extensions`; read as `client.extensions.<name>` | `{}` | the hosted entry module calls it at load |
| `mcpTools` | `{ id, register(server, context) }` packs registered by `registerProjectTools`; `full` profile only | `[]` | `PROJECTS_MCP_EXTENSIONS_ENTRY` replaces `mcp/src/extensions/manifest.ts` |

### Pages and navigation

The only routes under `/x` are two reviewed catch-all segments:
`src/app/(app)/x/[module]/[[...path]]/page.tsx` and
`src/app/(app)/projects/[projectId]/x/[module]/[[...path]]/page.tsx`. They look
up the registered page for the scope and module key, return 404 for anything
else (including malformed keys), run `requireAppAccess` with the page's
`requires`, and then load the component. Navigation and project tabs use the
same `navRequirementPasses` gate as built-in items. The registry is validated
when `src/app-host/hosted-slots.ts` loads, so a malformed hosted entry fails
the build or boot rather than a request.

### Legacy URL redirects

A `HostedPage` may declare `redirects: [{ from, segment? }]`. `from` must be one
of the reviewed sources in `HOSTED_REDIRECT_SOURCES`
(`src/app-host/extension-registry.ts`), each tied to one scope and module:
`/time`, `/time/approvals` and `/projects/:id/time` to `time-tracking`;
`/projects/:id/finance` and `/reports/budget-variance` to `project-finance`.
The target is always the declaring page, so it is a registered `/x/` page by
construction, and `validateHostedSlots` rejects any other source. The legacy
route segments call `redirectToHostedPage` (`src/app-host/hosted-redirect.ts`)
before their access check, keeping the query string. This was chosen over
`next.config.ts` redirects because those are fixed at config load and cannot
see which hosted pages are registered. Community-only builds register none, so
the legacy routes stay until they are removed.

### API routers

Routers receive `ExtensionRouterHelpers`: `requireInternalKey`,
`authorizeProjectsScope` and `createRouter()` (an Express router that can read
`:organizationId`), so the extension never imports API internals or carries
its own Express. `portalHost` is a typed `PortalHost` port (issues, goals,
goal and issue comments, discussions, attachment links, activity,
notification records) implemented over the Community services in
`apps/api/src/extensions/portal-host.ts`, for the hosted Client Portal.
Module keys must match `^[a-z][a-z0-9-]{1,39}$` and be
unique. With the Community manifest nothing is mounted and no extra route is
reachable.

### Extension-owned schema

`PROJECTS_SCHEMA_EXTENSIONS_DIR` points at a directory with `*.prisma` files
(models and enums only) and `migrations/`. `scripts/compose-prisma-schema.mjs`
copies Community's `prisma/schema` and `prisma/migrations` plus the extension
set into the gitignored `apps/api/prisma/.composed/`, and `prisma.config.ts`
points Prisma at it, so `generate`, `migrate` and `deploy` see one set.
Community files are never edited. The composer rejects generator or datasource
blocks, name or table collisions with Community, any field that references a
Community model (extension tables must not have relations to Community
tables), and badly named, colliding or empty migrations.

### Proof

`pnpm verify:extension-slots` exercises every slot with and without the
fixture in `scripts/fixtures/hosted-extension/`: schema composition (and the
fixture migration on a throwaway database on the isolated test server), the
SDK resource, API and MCP bundles and dev loaders, and the web dev alias.
`--web-build` additionally builds Next with and without the fixture and looks
for the marker; `--skip-db` skips the database step.

## Private feature record

Every private feature must record, before it ships:

1. Owner and product dependency (pinned public release).
2. Permissions and, if commercial, the module it belongs to — never a new
   permission/module without a real feature enforcing it.
3. Service scopes it uses (operator/service/worker) and the authorization
   boundary at each service.
4. Schema ownership: private schema additions must be extension-owned
   tables/migrations; shared domain migrations stay canonical.
5. Promotion intent: hosted-only vs hosted-first.

No cross-service database joins or foreign keys. Console authorizes locally;
Projects enforces organization/scope and records its own activity events.

## Promotion workflow

When a hosted-first feature is promoted to the community product:

1. Move the generic implementation into the canonical Projects repository.
2. Upgrade the private distribution to that release.
3. Migrate any extension-owned data explicitly (reviewed migration).
4. Delete the private implementation.
5. Record the supported package range and deployed build revision.

Feature lag between distributions is a release decision, not a second product
fork: shared security and correctness fixes are not delayed for promotion.
