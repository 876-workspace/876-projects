# 035 — Projects editions: Community and Cloud

Status: accepted, 2026-11-07. Tracking: PROJ-175 (initiative "Projects editions: Community and Cloud"; goals in PROJ and CLOUD).
Amends: [projects-hosted-extensions.md](projects-hosted-extensions.md), [projects-product-boundary.md](projects-product-boundary.md), [standalone-plan.md](standalone-plan.md).

## Context

Projects started inside the 876 ecosystem and is now a standalone repository that will become public. On main (2026-11-07):

- Provider selectors default to `local` when unset (`apps/api/src/configuration/providers.ts`). Selecting `876` fails at startup unless a hosted providers entry is installed.
- No 876 provider implementations are bundled. `providers/hosted-compose.ts` is an empty extension slot (`createHostedProviders` throws `876 providers are not installed in this build.`); Cloud substitutes it through `PROJECTS_PROVIDERS_ENTRY`.
- The identity contract (`providers/identity/types.ts`) uses small structural types, not 876 Core or Workspace clients.
- Time Tracking, Project Finance and Client Portal live here (`src/app/(app)/time`, `src/app/(app)/projects/[projectId]/finance`, `src/app/(app)/reports/budget-variance`, `src/app/portal`, `src/app/api/portal`, `apps/api/src/modules/{time,finance,portal}`, `time.prisma`, `finance.prisma`, `ClientGrant`), although they are to be proprietary.
- Only two UI extension locations exist, and the hosted substitutions (`PROJECTS_EXTENSIONS_ENTRY`, `PROJECTS_PROVIDERS_ENTRY`) work in production builds but not under `dev:web` (Turbopack) or `dev:api` (tsx).
- Agent guidance is stored and versioned in the API, but the MCP's operating instructions are compiled into the MCP, so changing them needs a release.
- The hosted product deploys straight from this repository to Netlify.
- The licence is AGPL-3.0.

## Decision

Projects has two editions built from one codebase:

- **Projects Community** (CE): this repository, public and self-hostable, configured by environment variables only.
- **Projects Cloud**: 876's private hosted distribution, assembled in the 876 monorepo from a pinned Community commit plus private providers, extensions and modules.

There is no fork and no copied domain code.

## Architecture

### Editions
- **Projects Community (CE)**: public, self-hostable product in `876-workspace/876-projects`. Canonical home of all shared Projects code: Next.js web (`src/`), Express API (`apps/api`), Prisma schema, SDK (`sdk/`, `@876/projects`), MCP (`mcp/`), CLI (`cli/`, `eight76`).
- **Projects Cloud**: 876's private hosted distribution, assembled in the 876 monorepo (`876-workspace/876`) from a **pinned CE commit** plus private code in `packages/projects-hosted` (providers, extensions, Console clients) and private module packages. It is never a fork or a copy.

### Composition flow
```
876 monorepo                                  Community repo (pinned commit)
apps/projects  ── scripts/projects-source.mjs ──► .projects-source/<sha> (managed worktree)
   │  dev:projects / build:projects                 │  next dev|build   (web)
   │  PROJECTS_EXTENSIONS_ENTRY ───────────────────►│  src/app-host/extensions.tsx   (replaced at build/dev)
   │  PROJECTS_PROVIDERS_ENTRY ────────────────────►│  apps/api/src/providers/hosted-compose.ts (empty slot, replaced)
   │  PROJECTS_SCHEMA_EXTENSIONS_DIR ──────────────►│  prisma schema + migrations (extension-owned tables)
   ▼
packages/projects-hosted  (providers/entry.ts, extensions/entry.ts, guidance-admin.ts, modules.ts, cloud-modules.ts)
packages/projects-{time,finance,portal}  (Cloud modules through the extension slots)
```
Substitution happens at build time and in dev (Phase 3). Community source never imports private modules; verify scripts assert a private marker appears only in hosted output.

### Extension slots (Community contracts, empty by default)
`uiLocations` (existing two), `pages` (fixed prefixes, reviewed catch-all), `navigation`, `projectTabs`, `apiRouters` (`/v1/organizations/:organizationId/x/<module>`, optional public routers), `schema` (extension-owned Prisma files + migrations, no FKs from Community tables), `sdkResources`, `mcpTools`, `guidanceSources`, `jobs`. No runtime injection, no marketplace.

### Providers (API)
`apps/api/src/providers/index.ts` resolves each capability from env selectors. Community: `local` (default) / `disk` / `s3`; after Phase 13 identity is split into `AuthenticationProvider` (`local`, `oidc`; Cloud: `876`) and `DirectoryProvider` (`local`; Cloud: `876`). Cloud supplies `876` implementations of identity, entitlements, flags, storage, billing, work, time through `PROJECTS_PROVIDERS_ENTRY`. Business rules and persistence stay in the API; Next.js and MCP are adapters.

### Module ownership
Community: Projects, Issues, Teams, Goals, Cycles, Calendar, non-financial Reports, Delivery (Agents, Runs, Briefs, Plans), Automation, Integrations, Documentation, Custom Data, Initiatives, Triage, Guidance. Cloud only: Time Tracking, Project Finance (incl. budget variance, rates, budgets, project billing), Client Portal (incl. client grants, `/portal`). Keys, permission IDs and data unchanged. Run/Execution timing, money formatting, report period nav, discussions/posts, plan artifacts, attachment links stay in Community.

### Server guidance
Projects API is authoritative (`GuidanceArtifact`/`Revision`/`Audit`/`Exposure`; stable/canary). The MCP bundles a short charter; all other instructions are seeded artifacts. A per-scope published version advances on publish/promote/rollback/retire; the MCP checks it at boundaries and at most every 60 s while active, appends one notice per change, and attaches at most one troubleshooting card to a failed tool call without altering the error. Permissions `guidance.read|draft|publish`; audit records the service app and the verified operator from a signed claim. Console (Cloud) administers platform guidance through a scoped client; Community self-hosters use the API. Labs (Cloud) adds opt-in announcements through `guidanceSources`.

### Console (Cloud)
App tabs = defaults by app kind + sections contributed by product packages keyed by app slug. Projects contributes Server Guidance and Labs. Module catalog = CE manifest + Cloud module declarations with explicit commercial decisions; persisted Core modules are reconciled read-only first.

### Local side-by-side
Community web 3008 / API 4030 / DB `projects_community`; Cloud web 3018 / API 4040 / DB `projects_cloud`; distinct cookies; MCP entries `projects-community` and `projects-cloud`.

### Safety
Workers never commit, push, deploy, read production data or change DNS. Historical migrations are never edited or deleted. Netlify: one production deploy per app after local verification, only with the user's go.


## Decisions

### Edition names and identifiers

Status: accepted (decision).

- Display names: **Projects Community** (short: CE, "Community") and **Projects Cloud** (short: "Cloud").
- Code and configuration identifiers: distribution `community` and `hosted` (for example `PROJECTS_DISTRIBUTION=community|hosted` if a flag is ever needed). Do not use "cloud" or "ce" as code identifiers.
- Keep the `@876/*` npm scope and persisted identifiers (`876-projects` app slug, permission IDs, module keys, cookie names) until PROJ-145 settles public naming. No global search-and-replace of "876".
- Removing 876 references means removing dependencies on 876 services, credentials, URLs, app-switcher links and 876 provider code from Community, not renaming packages.

**Why:** The user asked for short names for both editions. Persisted identifiers are compatibility contracts that Cloud must keep.

### Repository topology: Community is canonical, Cloud is composed

Status: accepted (decision).

- `876-workspace/876-projects` is the Community repository and the only home of shared Projects code (web, API, SDK, MCP, CLI, schema).
- Projects Cloud lives in the 876 monorepo: `packages/projects-hosted` (private providers, extensions, Cloud modules, Console clients) plus a thin runner app (`apps/projects`) that builds a pinned Community revision with `PROJECTS_PROVIDERS_ENTRY` and `PROJECTS_EXTENSIONS_ENTRY`.
- The pin is a recorded commit with provenance (same pattern as `vendor/projects-sdk/provenance.json`). Development uses a managed sibling checkout of Community at that commit (default `../876-projects`, overridable by `PROJECTS_SOURCE_DIR`). No git submodule.
- No fork and no copied domain code. A hosted-first feature that becomes generic is promoted into Community and deleted from Cloud.

**Why:** A fork doubles maintenance. A public repository cannot live inside the private monorepo. Submodules are fragile for agents.

### Module ownership between editions

Status: accepted (decision).

| Module | Community | Cloud |
| --- | --- | --- |
| Projects, Issues, Teams, Goals, Cycles, Calendar, Reports (non-financial), Delivery (Agents, Runs, Briefs, Plans), Automation, Integrations, Documentation, Custom Data, Initiatives, Triage, Guidance | yes | yes (from Community) |
| Time Tracking (`time-tracking`) | no | yes, Cloud module |
| Project Finance (`project-finance`), including budget-variance report, rates, budgets, project billing | no | yes, Cloud module |
| Client Portal (`client-portal`), including client grants and the `/portal` surface | no | yes, Cloud module |

Stays in Community even though it touches these areas: Run/Execution durations and timestamps, agent activity timing, `format-money` and other shared formatting, report period navigation, capacity (unless Phase 12 shows it is time-only), discussions and posts, plan artifacts, attachment links. Phase 12 classifies each shared piece explicitly in its report.

Module keys, permission IDs and persisted data for the three Cloud modules are unchanged.

**Why:** User decision 2026-11-07: Time Tracking, Project Finance and Client Portal are proprietary Cloud features.

### Community provider defaults are local

Status: accepted (decision).

- An unset provider selector resolves to `local` (`disk` for storage). Cloud sets `876` explicitly.
- Community configuration needed to run: `DATABASE_URL`, `PROJECTS_PUBLIC_URL`, a session secret, `AUTH_PROVIDER=local|oidc` (plus `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`), `STORAGE_PROVIDER=disk|s3` (plus `S3_*`).
- 876-only variables (`API_876_SECRET_KEY`, `NEXT_PUBLIC_*_URL` for Invoice/CRM/Couriers/Billing/Console/Commerce/Enterprise, `WORKOS_COOKIE_PASSWORD`) move to `deploy/876-hosted.env.example` and then to the monorepo.
- After Phase 6 the Community build contains no `876` provider implementation. Selecting `876` in a Community build fails at startup with a clear message.

**Why:** A fresh fork must not boot in hosted mode or call 876 services.

### Extension ADR amendment: named build-time slots

Status: accepted (decision).

Amend `docs/architecture/projects-hosted-extensions.md`. Still no runtime route injection, plugin marketplace or arbitrary composition. Add these named, typed, build-time slots, each with an empty Community default replaced through the hosted entry:
- `pages`: route segments under fixed hosted prefixes (for example `(app)/x/<module>/…`, `portal/…`, project tabs), rendered through a reviewed catch-all segment that only resolves registered extension pages.
- `navigation`: nav items and project tabs with `requires: { module, permission }`.
- `apiRouters`: Express routers mounted under `/v1/organizations/:organizationId/x/<module>` (and an optional public prefix for Portal) behind the existing auth middleware.
- `schema`: extension-owned Prisma schema files and migrations applied by the hosted build only; no foreign keys from Community tables to extension tables.
- `sdkResources` and `mcpTools`: private SDK resource classes and MCP tool packs registered at build time.
- `guidanceSources`: providers that may add guidance cards (Labs).

Each slot must work in `dev` and `build`.

**Why:** Moving whole modules to Cloud is impossible with only two UI slots. The amendment keeps review and build-time composition.

### Authentication is split from the directory; OIDC first

Status: accepted (decision).

- `AuthenticationProvider` handles sign-in, callback, session issue and verification, and sign-out: `local` (password) and `oidc` in Community; `876` in Cloud.
- `DirectoryProvider` owns organizations, members, roles and team people: `local` in Community; `876` in Cloud.
- One generic OIDC adapter (authorization code + PKCE, discovery) covers Clerk (OAuth applications), Auth0, Keycloak, Authentik, Entra and WorkOS AuthKit. Native vendor SDK adapters only when there is demand.
- External identities map to local users through a stored `(issuer, subject)` link; never compare provider user IDs across providers.
- The SDK contract does not change per provider; it adds a discovery call that lists enabled sign-in methods.

**Why:** Lets self-hosters use their own IdP without code changes, at the cost of one adapter instead of one per vendor.

### Storage: disk default, one S3-compatible adapter

Status: accepted (decision).

Community ships `disk` (default) and `s3` (any S3-compatible service: AWS, R2, MinIO, B2) behind the existing `StorageProvider` contract. 876 Storage is a Cloud provider.

**Why:** One adapter covers every compatible vendor.

### Server guidance: API is authoritative, small code-owned charter

Status: accepted (decision).

- The Projects API stores and publishes all guidance (existing `GuidanceArtifact`/`GuidanceRevision`/`GuidanceAudit`); no new registry.
- The MCP bundles only a short charter (how to identify the execution, resolve and fetch guidance, refresh, and behave when guidance is unavailable; user authorization and tool permissions are authoritative). Everything else in `sdk/src/guidance/agent-instructions.ts` becomes seeded artifacts.
- A per-organization published-version value advances on every publish, promote, rollback or retire. The MCP checks it at boundaries and at most once per 60 s during active use, and returns one compact notice on the next tool result.
- Dedicated permissions: `guidance.read`, `guidance.draft`, `guidance.publish` (covers promote, rollback, retire). `projects.platform.manage` no longer suffices for publishing.
- Audit records the calling service and the verified human operator, carried in a signed service-token claim. Untrusted headers are ignored.
- Troubleshooting guidance may declare `toolName` and `errorCode` in its applicability; the MCP attaches at most one matching card to a failed tool result per session and never alters the error.
- Guidance cannot change tool schemas, permissions or authorization.

**Why:** Agents misuse tools often and the fix must ship without a deploy. Attribution must name a person.

### No data loss or production changes without separate authorization

Status: accepted (constraint).

- Historical migrations are not deleted or edited. Tables for Cloud modules remain in existing databases; new Cloud tables are extension-owned.
- Persisted Core modules, plan grants and subscriptions are only reported on (read-only reconciliation) until a repair is approved.
- Workers never commit, push, deploy, run production migrations or read production data. The orchestrator owns git and deployment, and production actions need the user's explicit go.
- Netlify: one production deploy per app, no drafts, after local verification.

**Why:** User rules: workers never commit; Netlify credits are limited; production data must be preserved.

### Licensing is an open owner decision

Status: proposed (open owner decision) (assumption).

Community is AGPL-3.0 today. 876 owns the code, so it can ship private extensions, but accepting outside contributions requires a CLA or a permissive licence (MIT/Apache-2.0). The owner decides, with counsel, before the repository goes public. Phase 17 cannot complete until then.

**Why:** Legal decision; not an engineering default.

### Console app tabs are contributed by product packages

Status: accepted (decision).

Keep `appDetailSections(appKind)` defaults. Add a code-defined registry keyed by app slug (like `src/lib/console/module-registry.ts`) where a product's hosted package exports extra sections (`key`, `label`, `segment`, `icon`, `permission`). Each contributed section has its own route folder under `apps/[slug]/`; no catch-all page renders arbitrary sections. `@876/projects-hosted` contributes `guidance` (Server Guidance) and later `labs`.

**Why:** User asked for per-app tabs beyond app kind.

### Labs announcements are not rules

Status: accepted (decision).

Model announcements are a Cloud-only record (provider, model ID linked to the AI catalog, verified source URL, offer terms, data-retention and privacy disclosure, publish and expiry times, audience). Delivered through the `guidanceSources` slot only to organizations that opted in (`labs.modelDiscovery` preference, off by default), at most once per session at a boundary, labelled as from 876, never mandatory. Awareness is separate from permission to use a model. No scheduler, campaigns or automatic switching in this initiative.

**Why:** Limits risk of steering agents and covers free-model data retention.

### Cloud runs side by side with Community locally

Status: accepted (decision).

Local defaults: Community web 3008 / API 4030 with database `projects_community`; Cloud web 3018 / API 4040 with database `projects_cloud`; distinct session cookie names. Two MCP entries: `projects-community` and `projects-cloud`.

**Why:** The user wants to see both editions at once.

## Migration and data rules

- Historical migrations are never edited or deleted. Tables for Cloud-only modules remain in existing databases; Cloud code maps to them by name. New Cloud tables are extension-owned and are never referenced by Community foreign keys.
- Persisted hosted records (Core modules, plan grants, subscriptions, permission IDs, module keys) are preserved. Any change starts with a read-only reconciliation report; repairs need separate approval.
- The public-release baseline (fresh history or squashed migrations) is decided in Phase 17 together with the licence.

## Consequences

- Community becomes usable without 876 and contains no proprietary code or 876 credentials.
- Cloud owns its integrations and proprietary modules, and pins Community, so Community changes reach Cloud by bumping the pin rather than by merging forks.
- Extension slots become a reviewed public contract. Changing them is a breaking change for Cloud and needs a decision record.
- Some work moves from this repository to the monorepo (providers, three modules, Console clients); history for those files stays here.
- The licence choice (AGPL-3.0 with a CLA, or a permissive licence) must be made before the repository goes public.

## Delivery

| Phase | Title | Repository | Issues |
| --- | --- | --- | --- |
| 1 | Current MCP build and stale-client detection | Community | PROJ-174 |
| 2 | Edition boundary decision record (this document) | Community | PROJ-175 |
| 3 | Community defaults and dev-mode composition | Community | PROJ-142, PROJ-180 |
| 4 | Named build-time extension slots | Community | PROJ-181, PROJ-152 |
| 5 | Cloud runner in the 876 monorepo | Cloud | CLOUD-5, PROJ-146 |
| 6 | 876 providers move into the private composition | both | PROJ-151 |
| 7 | Correct the Projects module catalog in Console | Cloud | CLOUD-6, PROJ-147 |
| 8 | Guidance publication API | Community | PROJ-176 |
| 9 | MCP live guidance and tool-failure help | Community | PROJ-177 |
| 10 | Console per-app tabs and Server Guidance | Cloud | CONS-20, CLOUD-2 |
| 11 | Re-home Time Tracking, Project Finance and Client Portal in Cloud | Cloud | CLOUD-3 |
| 12 | Remove the three Cloud-only modules from Community | Community | PROJ-178 |
| 13 | Authentication split and OIDC sign-in | Community | PROJ-182, PROJ-143 |
| 14 | S3-compatible storage | Community | PROJ-179 |
| 15 | Self-host setup and packaging | Community | PROJ-154 |
| 16 | Labs foundation | Cloud | CLOUD-4 |
| 17 | Public release audit | Community | PROJ-156 |

Plans: "Projects editions architecture" and "Projects Community edition" (PROJ), "Projects Cloud distribution" (CLOUD). Each phase has a Brief on the Community or Cloud Run.
