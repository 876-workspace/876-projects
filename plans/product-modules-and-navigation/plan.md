---
title: Product modules and simplified navigation
---
Owner, 2026-12-15: trim 876 Projects to a focused project management app for a new organization. Advanced and agent-operations features stay in the code and data but are switched off by default, and every navigation surface follows one resolved module state. Planning only until the owner starts implementation; a cloud agent (Claude Duet) implements one phase per pull request into `feat/product-modules-and-navigation`.

## Summary

Checked on Projects main `8b3cb440a` (2026-12-15):

- **A module system already exists.** `sdk/src/product/modules.ts` defines 17 modules, `sdk/src/settings-catalog.ts` builds `PROJECTS_MODULE_CATALOG` (every module `enabledByDefault: true`, only `projects` and `issues` required) and `resolveProjectsModules()`. Organization overrides live in `projects_organization_modules` (`apps/api/src/modules/module-state/`). Settings → Modules (`src/app/(app)/settings/modules/page.tsx`) toggles them.
- **Two resolutions.** The API resolves modules in `apps/api/src/http/session-auth.ts:124-138` (entitlements provider + `effectiveModules`). The web resolves them again in `src/lib/auth/access-context.ts:81` from the Core app membership's `entitled_modules`. They can disagree.
- **Navigation is mostly one list.** Sidebar, phone dock, phone search and the command menu all read `PROJECTS_NAVIGATION` (`sdk/src/product/navigation.ts`) filtered by `resolveNavigation()`. Three lists sit outside it: project tabs (`src/app/(app)/projects/[projectId]/_components/project-tabs.tsx:63-108`), settings navigation (`src/app/(app)/settings/_lib/settings-nav.ts`) and keyboard shortcuts (`src/features/projects/shortcuts/registry.ts:148`).
- **Advanced features are not separate modules.** Fleet, the fleet usage dashboard, the AI catalog and routing pages all sit under `delivery` (207 API routes gate on it); the project Code tab has no module; the usage ring shows whenever `/fleet` is visible (`src/features/usage/usage-visibility.ts`).
- **Hosted bundling fails closed.** `packages/projects-hosted/src/modules.ts` in the 876 repository needs a commercial decision for every Projects module key; a new key without one fails its tests at the next SDK pin bump.

## Target

A new organization sees Home, My Work, Inbox, Projects, Issues, Goals, Cycles, Calendar, Docs, Reports, Teams and Settings. Runs, Agents, Customers, Time and the other standard modules stay on. Fleet, AI usage, the AI catalog and routing, Code, the Delivery Library, the Client Portal and Project Finance are off until an administrator turns them on. Existing organizations keep everything they use today.

## Decisions

- D01 Module catalog carries tier, default, dependencies and required capabilities
- D02 Advanced features become their own modules, entitled with their parent
- D03 Split-out modules gate screens; machine and service routes keep the parent gate
- D04 One resolved module state from the API feeds every surface
- D05 New organizations start lean; existing organizations keep their modules
- D06 Provider capability keys for module resolution
- D07 An unavailable module explains why

## Phases

| Phase | Name | Issue | Brief | Repository |
| --- | --- | --- | --- | --- |
| Phase 1 | Module registry fields and resolution | PROJ-822 | `briefs/01-module-registry-and-resolution.md` | 876-projects |
| Phase 2 | One navigation source for every surface | PROJ-823 | `briefs/02-one-navigation-source.md` | 876-projects |
| Phase 3 | Advanced modules off by default | PROJ-824 | `briefs/03-advanced-modules-off-by-default.md` | 876-projects |
| Phase 4 | Hosted bundling for the new module keys | PROJ-822 | `briefs/04-hosted-bundling-for-new-modules.md` | 876 |
| Phase 5 | Modules documentation | PROJ-824 | `briefs/05-modules-documentation.md` | 876 Projects docs |

Phases 1 to 3 run in order, one pull request each into `feat/product-modules-and-navigation`. Phase 4 runs in the 876 repository when the orchestrator bumps the Projects SDK pin after Phase 3 merges to main. Phase 5 runs last, by a local documentation worker (it needs the `docs.write` workflow). The provider registry plan (`plans/provider-registry/`) later replaces Phase 1's interim capability function (D06) without changing module definitions.

## Risks

| Risk | Mitigation |
| --- | --- |
| Existing organizations lose screens when defaults change | Phase 3 backfill writes an enabled row for every existing tenant (D05) |
| eight76 or MCP calls break when a screen module is off | Split-out modules never gate machine or service routes (D03) |
| Hosted entitlement fails closed on new keys | Phase 4 adds bundled decisions before the 876 SDK pin moves |
| Web and API disagree on modules | Web reads the API's resolved states (D04) |
| Dev and production share one database | The Phase 3 migration only inserts rows; it is safe to apply to production |

## Verification

- Scoped tests per phase (each Brief lists them).
- Phase 3: on a scratch database, create a new tenant and confirm `GET /modules` lists the seven advanced modules with `effective: false, reason: "disabled"`; confirm an existing tenant keeps them `effective: true`.
- Orchestrator browser check after Phase 3: a new local organization shows only the target navigation; the owner's organization shows the same navigation as before.
- `pnpm typecheck` once at the end, before the pull request to main.

## Out of scope

- Removing code or data for any module.
- New pages for the modules settings screen beyond grouping, reasons and dependency messages.
- The generic provider registry (`plans/provider-registry/`).
