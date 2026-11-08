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
lazy `createHostedProviders()` factory to avoid provider initialization cycles. Proof:
`scripts/verify-hosted-provider-composition.mjs`.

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
