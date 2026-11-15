# Evidence (verified 2026-11-15)

Commands were run against Community `origin/main` `2d782b98` (worktree `/root/projects/876-projects-release-plan`) and
the monorepo checkout `/root/projects/876` at `7fe06f2e3` (another agent's branch `fix/portal-author-config`, read only).

## Deployment

| Fact                                                                                                                                                                                              | Source                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Production is Netlify; "Deploys use the CLI from a developer machine; no repository is connected for automatic builds." Each production deploy costs 15 of 300 monthly credits.                   | `876/docs/deployment/netlify.md`, `876-projects/docs/deployment/netlify.md` |
| Vercel paused until about 2026-11-29.                                                                                                                                                             | same files, AGENTS.md                                                       |
| Every monorepo app has `vercel.json` with `ignoreCommand: node ../../scripts/vercel-ignore-build.mjs <app>`.                                                                                      | `876/apps/*/vercel.json`                                                    |
| The script deploys when the app **or any workspace it depends on** changes: "Most apps import `@876/core` and `@876/ui`, so a change there must redeploy every dependent". Unknown state deploys. | `876/scripts/vercel-ignore-build.mjs` header                                |
| `netlify.toml` files have build command and publish dir only (no `ignore`), which does not matter while no repository is connected.                                                               | `876/apps/*/netlify.toml`                                                   |
| Community Vercel config runs `pnpm build:api:deployment` (migrations and seeds) as the API build.                                                                                                 | `876-projects/vercel.ts`, `docs/deployment/netlify.md`                      |
| Community workflows: `commit-rules.yml`, `progressive-docs.yml`, `projects-migrations.yml`. Monorepo: 9 workflows. Actions are unreliable (memory: merge-as-you-go).                              | `.github/workflows/`                                                        |

## Versions and publication

| Fact                                                                                                               | Source                                                             |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Monorepo: every app and package `0.0.0`, except `@876/projects-hosted` `0.0.1`.                                    | `package.json` files                                               |
| Community: app, API, SDK, CLI `0.1.0`; MCP `0.2.0`; SDK, MCP, CLI have `private: false` and `publishConfig`.       | `package.json` files                                               |
| No release tags in either repository. Existing tags: `backup/live-view-v2-combined`, `portfolio-split-2026-10-20`. | `git tag`                                                          |
| `npm view` for `@876/projects`, `@876/projects-mcp`, `@876/agent-runtime` returns an error (not published).        | npm                                                                |
| Cloud pins Community by commit and SDK tarball sha256.                                                             | `876/projects/pin.json`, `876/vendor/projects-sdk/provenance.json` |

## Releases in Community

| Fact                                                                                                                                                      | Source                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `Release`: `projectId`, `name` (unique per Project), `description`, `status` planned/released/archived, `startDate`, `releaseDate`, `releasedAt`, Issues. | `apps/api/prisma/schema/release.prisma`                            |
| API `/v1/organizations/:organizationId/projects/:projectId/releases`; SDK `createReleasesResource`.                                                       | `apps/api/src/http/routes.ts:249`, `sdk/src/resources/releases.ts` |
| Detail page shows pull requests and deployments linked to the release's Issues.                                                                           | `src/features/projects/releases/release-detail-view.tsx:41-160`    |
| Create form placeholder `v1.0.0`.                                                                                                                         | `src/features/projects/releases/releases-view.tsx:120`             |

## Software map

| Fact                                                                                                                                                | Source                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Kinds include `application`, `service`, `package`; profile `sdk-library`; binding kinds `package`, `deployment-unit`; relations accept `toProject`. | `sdk/src/types/software.ts`, MCP `software_entity_upsert` schema |
| `ProjectDependency` (Project blocked by Project) exists; it is a scheduling relation, not a software dependency.                                    | `apps/api/prisma/schema/project-dependency.prisma`               |

## 876 Projects data

| Fact                                                                                                                        | Source                  |
| --------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Projects: Projects Cloud (`CLOUD`), 876 Console (`CONS`), 876 Invoice (`INV`), Projects Community (`PROJ`), Triage (`TRI`). | MCP `projects_list`     |
| Repositories registered: none.                                                                                              | MCP `repositories_list` |

## Package graph (monorepo `dependencies` on `@876/*`)

| Package                                                                                                                                                                       | Depends on                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `@876/core`                                                                                                                                                                   | —                                                                                                               |
| `@876/account`, `@876/communications`, `@876/console`, `@876/crm`, `@876/data-protection`, `@876/documents`, `@876/personalization`, `@876/storage`, `@876/time`, `@876/work` | `@876/core`                                                                                                     |
| `@876/telemetry`, `@876/server`, `@876/projects-time`                                                                                                                         | —                                                                                                               |
| `@876/billing`                                                                                                                                                                | core, documents, storage, telemetry                                                                             |
| `@876/platform`                                                                                                                                                               | account, billing, core, storage, telemetry, widgets                                                             |
| `@876/ui`                                                                                                                                                                     | account, communications, core, crm, telemetry, time, work                                                       |
| `@876/widgets`                                                                                                                                                                | core, ui                                                                                                        |
| `@876/work-widget`                                                                                                                                                            | ui, widgets, work                                                                                               |
| `@876/invoice`                                                                                                                                                                | billing, core, ui, documents, time, communications, platform                                                    |
| `@876/projects-hosted`                                                                                                                                                        | core, projects, projects-customers, projects-delivery-library, projects-finance, projects-portal, projects-time |

| App                        | Depends on                                                                                                                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@876/invoice-app`         | projects-hosted, account, billing, invoice, core, data-protection, communications, crm, platform, storage, telemetry, time, ui, widgets, work, work-widget              |
| `@876/console-app`         | account, billing, communications, console, core, data-protection, crm, invoice, platform, personalization, projects-hosted, storage, telemetry, time, ui, widgets, work |
| `@876/api` (Core)          | projects-hosted, billing, core, data-protection, invoice, platform, server, telemetry, work                                                                             |
| `@876/billing-api`         | billing, communications, core, data-protection, documents, server, storage, telemetry                                                                                   |
| `@876/crm-api`             | billing, core, crm, work                                                                                                                                                |
| `@876/work-api`            | core, data-protection, work                                                                                                                                             |
| `@876/time-api`            | core, time                                                                                                                                                              |
| `@876/documents-api`       | core, documents                                                                                                                                                         |
| `@876/communications-api`  | communications, core                                                                                                                                                    |
| `@876/widgets-api`         | core                                                                                                                                                                    |
| `@876/personalization-api` | personalization                                                                                                                                                         |
| `@876/enterprise`          | account, core, data-protection, platform, telemetry, ui                                                                                                                 |
| `@876/app` (`apps/876`)    | account, core, ui                                                                                                                                                       |

## Shared rules

| Fact                                                                                                                                                                                                                    | Source                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Guidance scopes: `system`, `organization`, `team`, `project` (one id). Applicability: workIntents, roles, executionPatterns, harnesses, modelDevelopers, modelFamilies, models, recoveryOnly, paths, tools, errorCodes. | `apps/api/prisma/schema/guidance.prisma`, `sdk/src/types/guidance.ts:33-53` |
| Mirrored repository instructions are refused for publication (`projects/guidance-mirrored-not-publishable`).                                                                                                            | `apps/api/src/modules/guidance/guidance.service.ts:705`                     |
| Importer: `cli/src/guidance-archive.ts`, server `guidance.instruction-archive.ts` (project scope, `sourceMode: mirrored`).                                                                                              |                                                                             |
| `.agents/` comparison between repositories: 24 identical, **37 different**, 33 only in the monorepo, 1 only in Community. `unversioned-defaults.md` is identical in both and says "Pinned at 1 or absent".              | `cmp` over `rules/` and `skills/`                                           |

## v0 findings

| Finding                                                                    | Count / place                                                                                                                                                 |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/v1/` in TS/TSX                                                           | ≈1,354 Community (apps, src, sdk, mcp, cli, packages); ≈2,925 monorepo                                                                                        |
| `manifest_version`                                                         | 69 monorepo references; `sdk/src/shared/core/types/provisioning.ts` in Community                                                                              |
| `PROJECTS_CLIENT_CONTRACT = 1`, `MIN_SUPPORTED_CLIENT_CONTRACT = 1`        | `sdk/src/client-compat.ts`                                                                                                                                    |
| `development_policy_adopt_v2`, `adoptV2`, `handleDevelopmentPolicyAdoptV2` | `mcp/src/tool-definitions.ts`, `mcp/src/handlers.ts`, `sdk/src/resources/delivery.ts`                                                                         |
| `policyVersion: 2`, `version: 1 \| 2`, `scopeVersion ≥ 2`                  | `apps/api/src/modules/delivery/delivery.policy-*.ts`, `delivery.worker-authorization.ts`, `delivery.schemas.ts:580`, `delivery.delegation-service.ts:220,256` |
| `RunFinalizationSnapshotV1`, `AttachmentCursorV1`                          | delivery finalization, attachments                                                                                                                            |
| `-v2` docs                                                                 | `docs/architecture/agents-docs-v2-contract.md`, `projects-live-view-v2.md`                                                                                    |
| Flag keys                                                                  | `crm_v2`, `console_search_bar_v2` (monorepo)                                                                                                                  |
