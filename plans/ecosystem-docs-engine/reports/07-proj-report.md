# Phase 7 Docs Migration Report — Group `proj` (`PROJ` and `CLOUD`)

- **Scope:** All 90 inventory rows in `research/inventory.md` §2 belonging to `PROJ` (81: Projects Community 62 + Projects CLI/SDK/MCP 19) and `CLOUD` (9: Projects Cloud).
- **Breakdown by inventory class:** `rewrite`: 42 (`PROJ`: 40, `CLOUD`: 2) · `generated`: 2 (`PROJ`: 2) · `history`: 43 (`PROJ`: 36, `CLOUD`: 7) · `obsolete`: 3 (`PROJ`: 3).
- **Output root:** `plans/ecosystem-docs-engine/staging/<KEY>/<layer>/<slug>.md`.
- **Code verification:** Read-only against `/root/projects/876-projects` (branch `feature/ecosystem-docs-engine`) and `/root/projects/876` (current `HEAD`). Code wins on every disagreement with legacy docs.

---

## 1. Migration ledger (`rewrite` files — 42 files)

_(Updated batch by batch as each group of legacy docs is verified against current code and staged as Markdoc pages.)_

### Batch 1 — `CLOUD` (2 legacy files → 4 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 19 | `/root/projects/876-projects/docs/architecture/projects-hosted-extensions.md` | `CLOUD` | `staging/CLOUD/guides/hosted-extensions-and-feature-promotion.md`, `staging/CLOUD/internals/hosted-extension-slots.md` | **Missing API slot and router helper:** Live `apps/api/src/extensions/manifest.ts` and `types.ts` include a fifth API slot `preferenceDefinitions` (merged with collision checks in `apps/api/src/extensions/preference-definitions.ts`) and expose `requireModules` on `ExtensionRouterHelpers` (`apps/api/src/extensions/mount.ts`), neither of which was listed in the legacy slot table. Also added `registerHostedActionClient` on `src/app-host/extensions.tsx` and verified the live Cloud manifest (`packages/projects-hosted/src/extensions/api.ts`) mounting Time Tracking, Project Finance, Customers, Delivery Library, and public Client Portal/Customers routers plus two guidance sources. |
| 172 | `/root/projects/876/docs/console-server-guidance.md` | `CLOUD` | `staging/CLOUD/guides/server-guidance-authoring-and-preview.md`, `staging/CLOUD/internals/server-guidance-delivery-and-auth.md` | **Consolidated MCP tool names:** Legacy doc referenced retired MCP tools `guidance_get(...)`, `guidance_resolve({ channel: 'canary' })`, and `brief_context`. Live `apps/api/src/modules/delivery/delivery.context-service.ts` emits `projects_read resource guidance {...}` for overflow and compact card retrieval under the 6-tool MCP surface. Also documented `MODEL_GUIDANCE_INLINE_CHARS` (`apps/api/src/configuration/guidance.ts`, default `6000`), Console's 10-second fetch timeout and `projects/guidance.*` permission namespace (`apps/console/src/lib/clients/projects/guidance.ts`), and verified `@876/projects-hosted-app` (`apps/projects/package.json`) verify command. |

### Batch 2 — `PROJ` Product Overview, Editions, Domain Model & Auth Planes (4 legacy files → 5 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 1 | `/root/projects/876-projects/docs/876-projects.md` | `PROJ` | `staging/PROJ/guides/projects-overview.md`, `staging/PROJ/internals/projects-domain-entities.md` | **Pre-extraction monorepo paths, outdated scripts, stale permission table & "Not built yet" list:** Legacy doc referenced `src/server` (now `apps/api/src`), monorepo dev scripts (`pnpm dev:projects`, `pnpm dev:projects:api`, `pnpm check:session-secret`), and an 8-surface permission table. Live `sdk/src/product/permissions.ts` (`PROJECTS_PERMISSION_CATALOG`) now defines **13** permission surfaces (adding `delivery`, `releases`, `deployments`, `teams`, `docs`), `package.json` uses `pnpm dev`, `pnpm dev:web`, `pnpm dev:api`, `pnpm dev:mcp`, and `pnpm db:deploy`, and previously listed "not built yet" features (`automation`, `webhooks`, `imports`, `custom-modules`, `templates`, `layouts`) are all implemented in `apps/api/src/modules/` (only `reports` remains `available: false` in `src/lib/modules/catalog.ts`). |
| 11 | `/root/projects/876-projects/docs/architecture/editions-feature-map.md` | `PROJ` | `staging/PROJ/guides/editions-feature-map.md` | **Matches `sdk/src/product/editions.ts` row-for-row; test coupling flagged:** Verified all 45 `EDITION_FEATURES` entries and `runtimeCapabilitiesSchema` (`sdk/src/delivery-capabilities.ts`). **Important for cleanup:** `sdk/src/product/editions.test.ts` reads `docs/architecture/editions-feature-map.md` directly and asserts row-for-row equality; deleting that legacy file during cleanup will break the test unless updated or retired (flagged in §5). |
| 52 | `/root/projects/876-projects/docs/projects/domain-model.md` | `PROJ` | `staging/PROJ/guides/projects-domain-model.md`, `staging/PROJ/internals/projects-domain-entities.md` | **Stale server path:** Legacy doc cited `src/server/modules/projects/project-lead.ts`; actual path is `apps/api/src/modules/projects/project-lead.ts`. Verified `applyProjectLead`, `getProjectProgress` (`apps/api/src/modules/projects/project-progress.service.ts`), `SOFTWARE_ENTITY_KINDS` (15 kinds, 10 relation types in `sdk/src/types/software.ts`), and `Project.health` / `revision` / Review / Finding invariants. |
| 51 | `/root/projects/876-projects/docs/projects/authorization-planes.md` | `PROJ` | `staging/PROJ/internals/authorization-planes.md` | **Stale server paths + undocumented operator-read bypass & MCP single-surface roles:** Legacy doc cited `src/server/http/session-auth.ts` and `src/server/modules/integration` (now `apps/api/src/http/session-auth.ts` and `apps/api/src/modules/integration`). Live `apps/api/src/http/module-access.ts` also short-circuits `requireModules` when `isOperatorRead(req, res)` is true, and `mcp/src/tool-policy.ts` now enforces per-operation `roles` narrowing on one unified 6-tool surface instead of hiding tools via profiles. Confirmed `module-state` still keeps the historical `software` disable veto on `documentation`. |

### Batch 3 — `PROJ` Issues, GitHub Magic Words, Formal GitHub Issues & Linear Compatibility (4 legacy files → 6 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 36 | `/root/projects/876-projects/docs/engineering/issue-tracking-foundation.md` | `PROJ` | `staging/PROJ/internals/issue-tracking-foundation.md` | **Stale server path, renamed command exports & shipped "deferred" capabilities:** Legacy doc cited `src/server/modules/issues/index.ts` (now `apps/api/src/modules/issues/index.ts`), named `createIssue` and `getIssueByIdentifier` (live `issues.service.ts` exports `create`, `createIssueInTransaction`, `retrieve`, `resolveIssue` alongside `updateIssue`, `changeIssueStatus`, `changeIssuePriority`, `assignIssue`, `moveIssueToProject`, `setIssueDueDate`, `archiveIssue`, `restoreIssue`, `listIssueActivity`), and listed Teams, bulk updates, sub-issues, triage, and visibility as deferred whereas live code implements `issue-team-authorization.ts`, `bulkUpdate`, `createSubIssues`, `resolveTriageEntry`, and `setIssueVisibility`. |
| 66 | `/root/projects/876-projects/docs/projects/github-magic-words.md` | `PROJ` | `staging/PROJ/guides/github-magic-words-and-automation.md`, `staging/PROJ/internals/github-development-links-and-webhooks.md` | **Matched live code closely:** Verified `CLOSING_WORDS`, `NON_CLOSING_WORDS`, `RELATION_WORDS`, `SKIP_WORDS`, `MAX_REFERENCES_PER_OBJECT = 20` (`apps/api/src/modules/development-links/magic-words.ts`), `parseSmartCommitCommands` (`smart-commits.ts`), `extractTeamNewKeys` (`team-new.ts`), and `sdk/src/branch-name.ts`. |
| 17 | `/root/projects/876-projects/docs/architecture/projects-formal-github-issues.md` | `PROJ` | `staging/PROJ/guides/formal-github-issues.md`, `staging/PROJ/internals/github-development-links-and-webhooks.md` | **Webhook byte limit drift (1 MiB → 4 MiB) + stale paths:** Legacy doc stated `POST /webhooks/github` rejects payloads over 1 MiB; live `apps/api/src/modules/code/code.ingress.ts` enforces `MAX_WEBHOOK_BYTES = 4 * 1024 * 1024` (**4 MiB**, matching serverless request limits; larger payloads require reconciliation). Legacy doc also cited `src/server/modules/code` (now `apps/api/src/modules/code`) and repeated `projects_read resource github_issue` twice; inventory cited `sdk/src/formal-issue` directory whereas the real file is `sdk/src/formal-issue.ts`. |
| 33 | `/root/projects/876-projects/docs/development/linear-compatibility.md` | `PROJ` | `staging/PROJ/guides/linear-compatibility-migration.md`, `staging/PROJ/reference/linear-compatible-graphql.md` | **Matched live code:** Verified `LINEAR_COMPAT_PATH = '/compat/linear/v1/graphql'`, `MAX_QUERY_DEPTH = 8`, `MAX_QUERY_COST = 10_000`, `REQUEST_TIMEOUT_MS = 15_000`, `MAX_PAGE_SIZE = 250`, and all error codes in `apps/api/src/modules/linear-compat/`. |

### Batch 4 — `PROJ` Plan Workspace, Preferences & Progressive Docs (3 legacy files → 5 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 21 | `/root/projects/876-projects/docs/architecture/projects-plan-workspace.md` | `PROJ` | `staging/PROJ/internals/plan-workspace.md` | **Added `PlanDocument` ownership:** Legacy doc mentioned `Plan`, `PlanRevision`, and `PlanAssociation` and historical Wiki extraction notes; live `apps/api/src/modules/plans/` also owns `PlanDocument` (`plan-documents.repository.ts`), plan phases (`plan-phases.service.ts`), and completeness validation (`plans.content.ts`). Dropped completed one-time Wiki extraction prose in favor of steady-state architecture. |
| 22 | `/root/projects/876-projects/docs/architecture/projects-preferences.md` | `PROJ` | `staging/PROJ/guides/preferences-and-planning-records.md`, `staging/PROJ/internals/preferences-resolution-and-policy.md` | **Minor cleanup & verified live defaults:** Verified all keys in `sdk/src/preferences/catalog.ts` (`docs.depth='standard'`, `docs.gate='off'`, `docs.approval='off'`, `planning.completenessCheck='off'`, delegation and usage keys), `PREFERENCE_PROFILES` (`sdk/src/preferences/profiles.ts`), and `allPreferenceDefinitions` (`apps/api/src/extensions/preference-definitions.ts`). Dropped link to `history` doc `execution-reviews-cloud-handoff.md` and fixed `"the the plan.import"` typo. |
| 24 | `/root/projects/876-projects/docs/architecture/projects-progressive-documentation.md` | `PROJ` | `staging/PROJ/guides/progressive-docs.md`, `staging/PROJ/internals/progressive-docs-engine.md` | **Major feature additions on `feature/ecosystem-docs-engine`:** Legacy doc pre-dated Phases 3–6 of the Ecosystem Docs Engine. Added live code capabilities: 28-tag allowlisted Markdoc pipeline (`sdk/src/docs-markdoc/{schema,parse,validate}.ts`) with AST-aware `DW-02`/`DW-08` checks (`docs.content-contracts.ts`), four-layer reader model (`src/features/docs/docs-layers.ts`: Guides, Reference, Internals, Operations + `"Using it / How it's built"` mode; note `sdk/src/docs-templates.ts` still lists 12 `DOCS_SET_KEYS` without an explicit `operations` set key yet), bulk archive/restore/delete (`docs.archive.ts`), inferred project docs config/archetypes (`docs.project-config.ts`), all 9 `DOC_GENERATOR_NAMES` (`sdk/src/doc-generator-contracts.ts`, adding `cli`, `config`, `job-registry`, `storybook` beyond the 6 legacy collectors), continuous reference mode (`docs-continuous.ts`), deterministic Markdoc Markdown export (`docs-markdown.ts`), and `llms.txt` (`docs-llms-txt.ts`). |

### Batch 5 — `PROJ` Delivery Lifecycle, Execution Reviews, AI Runtime Identity & AI Plans (5 legacy files → 5 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 16 | `/root/projects/876-projects/docs/architecture/projects-delivery-lifecycle.md` | `PROJ` | `staging/PROJ/internals/delivery-lifecycle.md` | **Missing `startup_failed` transitions from `connected`/`running`:** Live `apps/api/src/modules/delivery/delivery.runtime-service.ts` lines 46–47 allow `connected → startup_failed` and `running → startup_failed`, which legacy prose omitted. Verified 180 s stale threshold, 600 s lost cutoff (`agent-session.repository.ts:315`), 120 s finalization window, `server:recovery:<executionId>` idempotent recovery reports, and 86,400 s interruption diagnostics (`delivery.recovery-service.ts`). |
| 13 | `/root/projects/876-projects/docs/architecture/execution-reviews.md` | `PROJ` | `staging/PROJ/guides/execution-reviews-and-corrections.md` | **Missing `blocked` verdict & full taxonomy:** Legacy doc listed only 3 verdicts (`accepted`, `changes_requested`, `inconclusive`); live `sdk/src/types/reviews.ts` (`REVIEW_VERDICTS`) includes **`blocked`**. Added all 11 `FINDING_CATEGORIES`, 4 `FINDING_SEVERITIES`, 3 `REVIEW_PROVENANCES`, and automatic downgrade of imported `accepted` reviews carrying open `critical`/`major` findings (`apps/api/src/modules/reviews/reviews.service.ts:386`). |
| 50 | `/root/projects/876-projects/docs/projects/ai-runtime-identity.md` | `PROJ` | `staging/PROJ/internals/ai-runtime-identity.md` | **Inventory path note:** Inventory cited `sdk/src/ai-catalog.ts` (does not exist); real paths are `sdk/src/ai-runtime.ts`, `sdk/src/ai-execution-runtime.ts`, `sdk/src/ai-catalog/seed/`, and `apps/api/src/modules/ai-catalog/`. Dropped one-time 2026-10-22 migration/environment note in favor of durable architecture documentation. |
| 10 | `/root/projects/876-projects/docs/architecture/ai-plan-catalog.md` | `PROJ` | `staging/PROJ/guides/ai-plan-catalog-and-subscriptions.md`, `staging/PROJ/reference/ai-plans-and-subscriptions-api.md` | **Inventory path note:** Inventory cited `sdk/src/ai-plans.ts` (does not exist); actual contract file is `sdk/src/plan-catalog.ts` (as legacy doc body correctly noted). Consolidated cleanly with `docs/projects/fleet/plans-and-subscriptions.md` into one Guide + one Reference page. |
| 62 | `/root/projects/876-projects/docs/projects/fleet/plans-and-subscriptions.md` | `PROJ` | `staging/PROJ/guides/ai-plan-catalog-and-subscriptions.md`, `staging/PROJ/reference/ai-plans-and-subscriptions-api.md` | **Matched live code:** Verified `sdk/src/plan-catalog.ts` limits (prices max 30, buckets max 60, aliases max 30, batch import max 200), trailing-zero price normalization, immutable `projects_subscription_history`, and `projects/subscription-conflict` (`409`). |

### Batch 6 — `PROJ` Agent Connect, MCP Agent Guide, Guidance & Card Delivery (5 legacy files → 5 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 6 | `/root/projects/876-projects/docs/architecture/agent-connect.md` | `PROJ` | `staging/PROJ/guides/connect-a-harness.md`, `staging/PROJ/internals/agent-connect-oauth.md` | **Server OAuth endpoints not yet built & inventory path note:** Inventory cited `apps/api/src/modules/oauth`, which does not exist on disk (nor do `/connect` or `/.well-known/oauth-authorization-server` routes exist in `src/app/` or `apps/api/`). The CLI OAuth client (`cli/src/integration/connect.ts`, `connect-oauth.ts`, `credentials.ts`, plus `hook-run.ts` fallback) IS shipped and verified; documented shipped CLI behavior clearly alongside the pending server OAuth contract (flagged in §5). |
| 49 | `/root/projects/876-projects/docs/projects/agent-connect-skill.md` | `PROJ` | `staging/PROJ/guides/connect-a-harness.md` | **Consolidated with `agent-connect.md`:** Preserved exact agent skill instructions inside `{% visibility for="agents" %}` while noting the current server OAuth rollout status so agents do not misdiagnose a missing endpoint. |
| 74 | `/root/projects/876-projects/docs/projects/mcp-agent-guide.md` | `PROJ` | `staging/PROJ/guides/agent-sessions-and-mcp.md`, `staging/PROJ/internals/mcp-session-binding-and-notices.md` | **Cleaned up find/replace duplicates & retired doc link:** Legacy doc repeated `projects_read resource decision` and `projects_read resource plan_document` twice from automated tool-surface migration and linked `history` file `docs/architecture/harness-capture-contracts.md`. Verified `CHECK_INTERVAL_MS = 60_000`, `MAX_TRACKED = 200` (`mcp/src/live-guidance.ts`), `NOTICE_CHECK_INTERVAL_MS = 15_000`, `NOTICE_FETCH_TIMEOUT_MS = 1_500` (`mcp/src/notice-appender.ts`), and all 6 gateway tools (`mcp/src/gateway/`). |
| 18 | `/root/projects/876-projects/docs/architecture/projects-guidance.md` | `PROJ` | `staging/PROJ/internals/agent-guidance-and-card-delivery.md` | **Matched live code:** Verified `MCP_INSTRUCTIONS` (`sdk/src/guidance/agent-instructions.ts`), `seed.ts`, dual-key operator auth, `GuidanceVersion` 5 s cache TTL, `troubleshooting` resolution, and `apps/api/src/extensions/guidance-sources.ts`. |
| 67 | `/root/projects/876-projects/docs/projects/guidance-card-delivery.md` | `PROJ` | `staging/PROJ/internals/agent-guidance-and-card-delivery.md` | **Missing fifth card-delivery trigger (`delegate.start`):** Legacy doc listed only 4 triggers (`issue.create`, `issue_comment.create`, `session.start` as orchestrator, `session.end`). Live `mcp/src/card-delivery.ts` (`triggerFor`) also fires `delegation-started` on `delegate.start`, with a 2,000 ms abort timeout. |

### Batch 7 — `PROJ` Agent Delegation, Routing, Execution Rules & Runtime Retention (5 legacy files → 5 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 7 | `/root/projects/876-projects/docs/architecture/agent-delegation.md` | `PROJ` | `staging/PROJ/internals/agent-delegation-architecture.md` | **Matched live code closely:** Verified `startupWindowMs = 240_000`, `reportWaitMs = 30_000`, `heartbeatMs = 60_000` (`cli/src/daemon/engine.ts`), `session-artifacts.ts`, `command-channel.ts`, `resume.ts`, `runtimes/t3.ts`, and `mcp/src/delegate-tools.ts`. |
| 8 | `/root/projects/876-projects/docs/architecture/agent-routing.md` | `PROJ` | `staging/PROJ/guides/agent-routing-and-route-health.md` | **Retired MCP tool name (`route_health_list`):** Legacy doc cited `route_health_list` as an MCP tool, which no longer exists under the 6-tool gateway surface; route health lives on `GET`/`POST /v1/organizations/:organizationId/delivery/route-health` (`apps/api/src/modules/delivery/delivery.routes.ts`). Verified `cli/src/daemon/profiles.ts`, `preflight.ts`, and `quota.ts`. |
| 14 | `/root/projects/876-projects/docs/architecture/execution-rules.md` | `PROJ` | `staging/PROJ/guides/execution-rules-and-policy.md`, `staging/PROJ/internals/execution-rules-engine.md` | **Inventory path note:** Inventory cited `sdk/src/execution-rules.ts` (does not exist); the real contract file is `sdk/src/execution-policy.ts`. Verified `defaultDeps = { plans: noPlanDataTreatment }` in `apps/api/src/modules/delivery/delivery.execution-policy-service.ts`. Consolidated cleanly with `docs/projects/fleet/execution-policy.md`. |
| 58 | `/root/projects/876-projects/docs/projects/fleet/execution-policy.md` | `PROJ` | `staging/PROJ/guides/execution-rules-and-policy.md`, `staging/PROJ/internals/execution-rules-engine.md` | **Matched live code:** Verified all limits, 3 enforcement checkpoints, violation codes, and audit events across `sdk/src/execution-policy.ts`, `apps/api/src/modules/delivery/delivery.execution-policy*.ts`, and `cli/src/daemon/eligibility.ts`. |
| 25 | `/root/projects/876-projects/docs/architecture/projects-runtime-retention.md` | `PROJ` | `staging/PROJ/internals/runtime-history-and-retention.md` | **Removed script, retired Live view, & split module ownership:** Legacy doc instructed running `node scripts/check-pr-policy.mjs` (file no longer exists), referenced retired "Compact Live" view, and included a one-time local ingestion benchmark (`945ms` vs `1791ms`). Also inventory pointed solely at `apps/api/src/modules/agent-capture`, whereas the append-only runtime flight recorder & observer credentials live in `apps/api/src/modules/runtime/` while `apps/api/src/modules/agent-capture/agent-capture.retention-service.ts` (`expireAgentArtifacts`, batch limit 500) separately expires private transcript/trace file bytes on the daily internal cron. |

### Batch 8 — `PROJ` Fleet Operations, Daemon, Quota, Heavy Queue, Shims, Capture & T3 (10 legacy files → 9 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 54 | `/root/projects/876-projects/docs/projects/fleet/README.md` | `PROJ` | `staging/PROJ/operations/daemon-install-runbook.md`, `staging/PROJ/operations/machines-and-fleet-runbook.md` | **Index page absorbed into operations runbooks:** Every linked Fleet guide migrated into dedicated Operations, Guide, or Internals pages. |
| 55 | `/root/projects/876-projects/docs/projects/fleet/accounts-and-quota-windows.md` | `PROJ` | `staging/PROJ/guides/accounts-and-quota-windows.md` | **CLI-only fleet/usage commands & inventory path note:** Legacy doc labelled `eight76 fleet` and `eight76 usage` as MCP tools; in live `mcp/src/operations/catalog.ts`, `'fleet.status'` (`eight76 fleet`) and `'usage.summary'` (`eight76 usage`) have `route: 'cli'` (CLI-only, retired from MCP). Inventory cited `sdk/src/usage.ts` (does not exist); real paths are `sdk/src/accounts.ts` and `sdk/src/usage-ledger.ts`. |
| 56 | `/root/projects/876-projects/docs/projects/fleet/cleanup-and-safe-stop.md` | `PROJ` | `staging/PROJ/operations/cleanup-and-safe-stop-runbook.md` | **Matched live code closely:** Verified `cli/src/daemon/cleanup.ts`, `stop-rules.ts`, `observer.ts`, `processes.ts`, `classify.ts`, `ports.ts`, `engine.ts`, `outbox.ts`, `sdk/src/agent-end-reason.ts`, and `sdk/src/notices.ts`. |
| 57 | `/root/projects/876-projects/docs/projects/fleet/daemon-install.md` | `PROJ` | `staging/PROJ/operations/daemon-install-runbook.md` | **Matched live code:** Verified `cli/src/daemon/service.ts`, `machine.ts`, `machine-monitor.ts`, `commands.ts`, `cli/src/integration/doctor.ts`, and `scripts/agent-tools/install.sh`. Noted that `eight76 connect` server OAuth endpoints are not yet live (use `eight76 login` until rolled out). |
| 59 | `/root/projects/876-projects/docs/projects/fleet/heavy-queue-and-locks.md` | `PROJ` | `staging/PROJ/operations/heavy-queue-and-operation-locks.md` | **Inventory path note:** Inventory cited `cli/src/daemon/heavy-queue.ts` (does not exist); the real queue module is `cli/src/daemon/queue.ts`. Verified `DEFAULT_COST_MB` (`costs.ts`), `decideHeavyAdmission` (`queue.ts`), `computeVerificationFingerprint` (`fingerprint.ts`), `OperationLease` (`operation-lock.ts`), and `delivery.locks-service.ts`. |
| 60 | `/root/projects/876-projects/docs/projects/fleet/live-capture-and-harnesses.md` | `PROJ` | `staging/PROJ/internals/live-capture-and-harnesses.md` | **Retired `task_update` tool & Live view wording:** Legacy doc cited retired MCP tool `task_update` (now `projects_write`/`projects_session update`) and used the phrase "Live view" (renamed to live agent telemetry / `/agents` & `/fleet` to avoid confusion with the retired Live view model). Verified `VOLUME_CAP_EVENTS = 5_000` (`cli/src/daemon/taps/runner.ts`), `scrubToTier0`, `TAP_LEVELS`, and `observerHealth` states. |
| 61 | `/root/projects/876-projects/docs/projects/fleet/machines-and-fleet-view.md` | `PROJ` | `staging/PROJ/operations/machines-and-fleet-runbook.md` | **CLI-only `eight76 fleet` clarification:** Legacy doc listed `eight76 fleet` under "MCP tools"; live `mcp/src/operations/catalog.ts` marks `'fleet.status'` as `route: 'cli'` (`eight76 fleet`), while `projects_context` continues appending the single-line `Machines:` summary. Verified `MACHINE_ONLINE_TTL_SECONDS = 180`, `HEARTBEAT_MS = 60_000`, and `sdk/src/daemon-commands.ts` remote allowlist. |
| 63 | `/root/projects/876-projects/docs/projects/fleet/repo-shim-and-machine-guard.md` | `PROJ` | `staging/PROJ/operations/repo-shim-and-machine-guard.md` | **Matched live code exactly:** Programmatically verified `cli/src/guard/signatures.json` contains exactly **88** signatures across **32** tools (`check`: 33, `test`: 17, `build`: 31, `install`: 7), plus `scripts/heavy.mjs`, `cli/src/guard/{entry.sh,main.ts,busy.ts}`, and `cli/src/daemon/proc-scan.ts`. |
| 64 | `/root/projects/876-projects/docs/projects/fleet/t3-multi-account-setup.md` | `PROJ` | `staging/PROJ/guides/t3-multi-account-setup.md` | **Inventory path note & verified T3 runtime:** Inventory cited `cli/src/daemon/t3.ts` (does not exist); the real files live in `cli/src/daemon/runtimes/t3.ts`, `t3-connect.ts`, `t3-credentials.ts`, `t3-probe.ts`, and `cli/src/daemon/t3-usage-source.ts`. |
| 65 | `/root/projects/876-projects/docs/projects/fleet/usage-preflight-and-buckets.md` | `PROJ` | `staging/PROJ/operations/usage-preflight-and-buckets.md` | **Matched live code exactly:** Verified all 5 seed rules and probe models in `cli/src/daemon/buckets.json`, `LEDGER_STALE_SECONDS = 1800` (`usage-ledger.ts`), `LEDGER_API_CACHE_MS = 30_000`, `usage-preflight.ts`, `usage-probe.ts`, `usage-readers.ts`, and `usage-command.ts`. |

### Batch 9 — `PROJ` Development, Web App, Self-Hosting & Vercel Deployment (4 legacy files → 3 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 31 | `/root/projects/876-projects/docs/development/README.md` | `PROJ` | `staging/PROJ/guides/local-development-and-web-app.md` | **Stale 4-workspace layout, `src/server` paths & Turbopack contradiction:** Legacy doc stated 4 workspaces (`.`, `sdk`, `mcp`, `cli`) with API under `src/server/` and `prisma/`; live `pnpm-workspace.yaml` defines **5** workspaces (`.`, `apps/*`, `sdk`, `mcp`, `cli`) with API in `apps/api/`. Line 37 also contradicted line 23 by claiming web dev starts Turbopack whereas `package.json` runs `next dev --webpack --port 3008`. Also verified `sdk/src/client-compat.ts` (`MIN_CLIENT_VERSION = '0.0.0'`) and `scripts/876-projects-mcp`. |
| 35 | `/root/projects/876-projects/docs/development/web.md` | `PROJ` | `staging/PROJ/guides/local-development-and-web-app.md` | **Consolidated with `docs/development/README.md`:** Preserved `/agents`, `projects-agents` flag, Progressive Docs reader, and `pnpm --filter @876/projects-app` / root commands cleanly. |
| 34 | `/root/projects/876-projects/docs/development/self-hosting.md` | `PROJ` | `staging/PROJ/operations/self-hosting-configuration.md` | **3 additional provider selectors in code:** Legacy doc listed 6 selectors (`IDENTITY`, `FLAGS`, `STORAGE`, `BILLING`, `WORK`, `TIME`); live `apps/api/src/configuration/providers.ts` validates **9** selectors (adding `ENTITLEMENTS_PROVIDER`, `RUNTIME_FEATURES_PROVIDER`, and `PREFERENCE_POLICY_PROVIDER`). Verified `S3_*`, `OIDC_*`, `LOCAL_AUTH_SECRET`, `LOCAL_SERVICE_KEY`, and `LOCAL_STORAGE_DIR` validation rules. |
| 32 | `/root/projects/876-projects/docs/development/deploy.md` | `PROJ` | `staging/PROJ/operations/vercel-deployment-runbook.md` | **Bug / path mismatch in root `server.js` + documented all 11 live crons:** Legacy doc (and `server.js` line 5) state `pnpm build:api` produces `dist/server/index.js` exported by root `server.js`. Live `apps/api/tsup.config.ts` sets `outDir: 'dist'` inside `apps/api/`, producing **`apps/api/dist/index.js`** and **`apps/api/dist/server.js`** (as `apps/api/package.json` `"start"` and `scripts/verify-self-hosted.mjs` expect), leaving root `server.js` pointing at a stale `./dist/server/index.js` path (flagged in §5!). Also documented all 11 live cron jobs directly from `vercel.ts`. |

---

## 2. `generated` files (2 files — not rewritten)

Per the Phase 7 brief, `generated` files are not rewritten into hand-authored Markdoc pages.

| # | Legacy file | Project | Generator status |
| --: | --- | --- | --- |
| 75 | `/root/projects/876-projects/docs/projects/modern-work-vocabulary/terminology.md` | `PROJ` | Generated by `scripts/generate-projects-vocabulary.ts` from `sdk/src/vocabulary.ts` (`generateTerminologyTable`, `VOCABULARY_VERSION`). Exported SDK vocabulary types/constants are covered by the Phase 6 `typedoc` generator (`sdk-reference`), while no dedicated `vocabulary` collector exists yet in `DOC_GENERATOR_NAMES` (flagged in §5). |
| 76 | `/root/projects/876-projects/docs/projects/software-vocabulary.md` | `PROJ` | Generated by `scripts/generate-software-vocabulary.ts` from `sdk/src/software-vocabulary.ts` (`generateSoftwareVocabularyDocument`) and `sdk/src/docs-vocabulary.ts` (`generateDocsVocabularyDocument`). Exported SDK vocabulary types/constants are covered by the Phase 6 `typedoc` generator (`sdk-reference`), while no dedicated `vocabulary` collector exists yet in `DOC_GENERATOR_NAMES` (flagged in §5). |

---

## 3. Non-migrated files (`obsolete` — 3 files; `history` — 43 files)

Per the Phase 7 brief and D06, `obsolete` and `history` files are **not** rewritten into Markdoc pages. They remain untouched by this worker and will be removed by the orchestrator during cleanup with full git history preserved (and `history` decisions/plans recorded as Decision/Plan records).

### 3.1 `obsolete` files (3 files — do not migrate; delete)

| # | Legacy file | Project | Title / reason not migrated |
| --: | --- | --- | --- |
| 20 | `/root/projects/876-projects/docs/architecture/projects-live-view.md` | `PROJ` | Live view (retired Live view model) |
| 39 | `/root/projects/876-projects/docs/history/PROJ-388-issue-markdown-rendering-components.md` | `PROJ` | PROJ-388 issue page: Markdown rendering source (removed pre-extraction monorepo paths) |
| 40 | `/root/projects/876-projects/docs/history/PROJ-388-issue-view.html` | `PROJ` | PROJ-388 · 876 Projects (static HTML prototype) |

### 3.2 `history` files (43 files — do not migrate; Decision / plan history)

| # | Legacy file | Project | Title |
| --: | --- | --- | --- |
| 2 | `/root/projects/876-projects/docs/architecture/022-876-projects.md` | `PROJ` | 022 — 876 Projects |
| 3 | `/root/projects/876-projects/docs/architecture/032-projects-development-execution-foundation.md` | `PROJ` | 032 — Projects development execution foundation |
| 4 | `/root/projects/876-projects/docs/architecture/033-projects-rich-editor-engine.md` | `PROJ` | 033 — Projects rich plan editor engine |
| 5 | `/root/projects/876-projects/docs/architecture/035-projects-editions.md` | `PROJ` | 035 — Projects editions: Community and Cloud |
| 9 | `/root/projects/876-projects/docs/architecture/agents-docs-contract.md` | `PROJ` | Agents, instructions and Progressive Docs — shared contract |
| 12 | `/root/projects/876-projects/docs/architecture/execution-reviews-cloud-handoff.md` | `CLOUD` | Execution reviews: Cloud handoff |
| 15 | `/root/projects/876-projects/docs/architecture/harness-capture-contracts.md` | `PROJ` | Harness capture contracts — what each agent actually exposes |
| 23 | `/root/projects/876-projects/docs/architecture/projects-product-boundary.md` | `PROJ` | Projects product boundary |
| 26 | `/root/projects/876-projects/docs/architecture/projects-team-access.md` | `PROJ` | Team work authorization decision |
| 27 | `/root/projects/876-projects/docs/architecture/projects-team-identifiers.md` | `PROJ` | Team Issue identifier decision |
| 28 | `/root/projects/876-projects/docs/architecture/projects-teams-domain.md` | `PROJ` | Projects Teams domain decision |
| 29 | `/root/projects/876-projects/docs/architecture/standalone-phase-4b.md` | `PROJ` | Phase 4b: Projects service boundary (PROJ-6) |
| 30 | `/root/projects/876-projects/docs/architecture/standalone-plan.md` | `PROJ` | Standalone, open-source restructure |
| 37 | `/root/projects/876-projects/docs/history/FREEZE.md` | `PROJ` | Product Freeze |
| 38 | `/root/projects/876-projects/docs/history/FROZEN_DEPENDENCIES.md` | `PROJ` | Recovered Shared Dependencies |
| 41 | `/root/projects/876-projects/docs/history/README.md` | `PROJ` | Extraction history |
| 42 | `/root/projects/876-projects/docs/history/SECURITY_REVIEW.md` | `PROJ` | Sensitive history review |
| 43 | `/root/projects/876-projects/docs/implementation/github-pull-request-review-surface.md` | `PROJ` | GitHub Pull Request Review Surface — Implementation Plan |
| 44 | `/root/projects/876-projects/docs/implementation/project-posts-feed.md` | `PROJ` | Project Posts feed audit and implementation |
| 45 | `/root/projects/876-projects/docs/implementation/standalone-decoupling/catalog-reconciliation.json` | `CLOUD` | Standalone decoupling catalog reconciliation (`catalog-reconciliation.json`) |
| 46 | `/root/projects/876-projects/docs/implementation/standalone-decoupling/inventory.json` | `PROJ` | Standalone coupling inventory data (`inventory.json`) |
| 47 | `/root/projects/876-projects/docs/implementation/standalone-decoupling/inventory.md` | `PROJ` | Standalone coupling inventory |
| 48 | `/root/projects/876-projects/docs/implementation/visual-plans-and-exhibits.md` | `PROJ` | 876 Projects: Visual Plans and Exhibits (revised implementation plan) |
| 68 | `/root/projects/876-projects/docs/projects/linear-compatibility/entity-mapping.md` | `PROJ` | Entity mapping contract |
| 69 | `/root/projects/876-projects/docs/projects/linear-compatibility/feature-matrix.md` | `PROJ` | Linear compatibility: capability audit |
| 70 | `/root/projects/876-projects/docs/projects/linear-compatibility/initial-backlog.md` | `PROJ` | Initial backlog beyond the existing L1–L3 siblings |
| 71 | `/root/projects/876-projects/docs/projects/linear-compatibility/plan.md` | `PROJ` | Linear compatibility and issue-management maturity |
| 72 | `/root/projects/876-projects/docs/projects/linear-compatibility/sdk-coverage.md` | `PROJ` | Linear SDK v1 compatibility contract |
| 73 | `/root/projects/876-projects/docs/projects/linear-compatibility/worker-rules.md` | `PROJ` | Worker rules: Linear compatibility initiative |
| 77 | `/root/projects/876-projects/docs/projects/teams-core-contract.md` | `PROJ` | Core contracts for Projects Teams |
| 78 | `/root/projects/876-projects/docs/projects/teams-implementation.md` | `PROJ` | Teams implementation status |
| 79 | `/root/projects/876-projects/docs/projects/work-graph-parity/plan.md` | `PROJ` | Linear and Jira parity: Projects, Code/GitHub, Initiatives |
| 80 | `/root/projects/876-projects/docs/projects/work-graph-parity/specs/e2-portfolio-parity.md` | `PROJ` | Slice E2: Portfolio and intelligence parity (Issue PROJ-126) |
| 81 | `/root/projects/876-projects/docs/projects/work-graph-parity/specs/g3-github-surfaces.md` | `PROJ` | Slice G3: GitHub surfaces and notifications (Issue PROJ-121) |
| 82 | `/root/projects/876-projects/docs/projects/work-graph-parity/specs/i2-initiatives-ui.md` | `PROJ` | Slice I2: Initiatives UI (Issue PROJ-124) |
| 83 | `/root/projects/876-projects/docs/projects/work-graph-parity/specs/p4-execution-tabs.md` | `PROJ` | Slice P4: Project execution tabs and views (Issue PROJ-118) |
| 84 | `/root/projects/876-projects/docs/projects/work-graph-parity/specs/proj-130-live-view.md` | `PROJ` | Issue PROJ-130: Live view outcomes and agent card status |
| 85 | `/root/projects/876-projects/docs/projects/work-graph-parity/specs/worker-rules.md` | `PROJ` | Worker brief: 876 Projects parity initiative |
| 252 | `/root/projects/876/docs/delivery/projects-cloud/cutover.md` | `CLOUD` | Projects Cloud deployment cutover plan (not executed) |
| 253 | `/root/projects/876/docs/delivery/projects-standalone/activation-first-admin.md` | `CLOUD` | Projects hosted activation and first administrator |
| 254 | `/root/projects/876/docs/delivery/projects-standalone/lifecycle-contract.md` | `CLOUD` | Projects hosted lifecycle contract |
| 255 | `/root/projects/876/docs/delivery/projects-standalone/plan.md` | `CLOUD` | Projects standalone product and 876 hosted integration |
| 283 | `/root/projects/876/docs/migrations/portfolio-split/projects-removal.md` | `CLOUD` | Projects removal |

---

## 4. Validation results (47 staged Markdoc pages)

Validated with `validateMarkdoc` + `extractMarkdocLintSignals` from `sdk/src/docs-markdoc` via `pnpm --filter @876/projects exec tsx ../plans/ecosystem-docs-engine/staging/PROJ/_validate-proj.mts` (temporary script deleted after passing final run). Checks verified:

1. Phase 5a Markdoc schema & allowlist validation (`validateMarkdoc`: **0 errors**).
2. Front matter completeness (`title`, `summary`, `layer`, `kind`, `sources`, `replaces`), valid `layer` (`guides | reference | internals | operations`) and `DOCS_UNIT_KINDS`.
3. Strict DW-08 check (zero raw code paths or file extensions in `title`, `summary`, or Guides/Reference reader prose and `callout`/`steps`) and DW-02 secret scan.
4. On-disk existence in `/root/projects/876-projects` or `/root/projects/876` for every front-matter `sources` path and every `{% source path="..." /%}` tag.
5. 100% coverage of all **42/42** `rewrite` inventory files across `replaces:`.

| Page path (`plans/ecosystem-docs-engine/staging/...`) | Layer | Kind | `validateMarkdoc` | DW-08 / DW-02 / source paths | Result |
| --- | --- | --- | --- | --- | --- |
| `CLOUD/guides/hosted-extensions-and-feature-promotion.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CLOUD/guides/server-guidance-authoring-and-preview.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `CLOUD/internals/hosted-extension-slots.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CLOUD/internals/server-guidance-delivery-and-auth.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/guides/accounts-and-quota-windows.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `PROJ/guides/agent-routing-and-route-health.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `PROJ/guides/agent-sessions-and-mcp.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `PROJ/guides/ai-plan-catalog-and-subscriptions.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `PROJ/guides/connect-a-harness.md` | `guides` | `quickstart` | 0 errors | 0 errors | PASS |
| `PROJ/guides/editions-feature-map.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `PROJ/guides/execution-reviews-and-corrections.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `PROJ/guides/execution-rules-and-policy.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `PROJ/guides/formal-github-issues.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `PROJ/guides/github-magic-words-and-automation.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `PROJ/guides/linear-compatibility-migration.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `PROJ/guides/local-development-and-web-app.md` | `guides` | `quickstart` | 0 errors | 0 errors | PASS |
| `PROJ/guides/preferences-and-planning-records.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `PROJ/guides/progressive-docs.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `PROJ/guides/projects-domain-model.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `PROJ/guides/projects-overview.md` | `guides` | `overview` | 0 errors | 0 errors | PASS |
| `PROJ/guides/t3-multi-account-setup.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `PROJ/internals/agent-connect-oauth.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/internals/agent-delegation-architecture.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/internals/agent-guidance-and-card-delivery.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/internals/ai-runtime-identity.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/internals/authorization-planes.md` | `internals` | `permissions` | 0 errors | 0 errors | PASS |
| `PROJ/internals/delivery-lifecycle.md` | `internals` | `workflow` | 0 errors | 0 errors | PASS |
| `PROJ/internals/execution-rules-engine.md` | `internals` | `business-rule` | 0 errors | 0 errors | PASS |
| `PROJ/internals/github-development-links-and-webhooks.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/internals/issue-tracking-foundation.md` | `internals` | `data-model` | 0 errors | 0 errors | PASS |
| `PROJ/internals/live-capture-and-harnesses.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/internals/mcp-session-binding-and-notices.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/internals/plan-workspace.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/internals/preferences-resolution-and-policy.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/internals/progressive-docs-engine.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/internals/projects-domain-entities.md` | `internals` | `data-model` | 0 errors | 0 errors | PASS |
| `PROJ/internals/runtime-history-and-retention.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `PROJ/operations/cleanup-and-safe-stop-runbook.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `PROJ/operations/daemon-install-runbook.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `PROJ/operations/heavy-queue-and-operation-locks.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `PROJ/operations/machines-and-fleet-runbook.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `PROJ/operations/repo-shim-and-machine-guard.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `PROJ/operations/self-hosting-configuration.md` | `operations` | `config` | 0 errors | 0 errors | PASS |
| `PROJ/operations/usage-preflight-and-buckets.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `PROJ/operations/vercel-deployment-runbook.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `PROJ/reference/ai-plans-and-subscriptions-api.md` | `reference` | `endpoint` | 0 errors | 0 errors | PASS |
| `PROJ/reference/linear-compatible-graphql.md` | `reference` | `endpoint` | 0 errors | 0 errors | PASS |

**Totals:** `47` pages staged (`PROJ`: 43 · `CLOUD`: 4), **0 errors**, **42/42** `rewrite` files covered.

---

## 5. Pages and code findings needing a human decision

1. **Bug in root `server.js` Vercel API entrypoint (`PROJ/operations/vercel-deployment-runbook.md`):** Root `server.js` still exports from `./dist/server/index.js` (pre-workspace-split output path, stale since Nov 3), whereas `apps/api/tsup.config.ts` (`outDir: 'dist'`) builds to `apps/api/dist/index.js` and `apps/api/dist/server.js` (matching `apps/api/package.json` `"start"` and `scripts/verify-self-hosted.mjs`). Fix `server.js` (or `apps/api/tsup.config.ts`) before deploying `876-projects-api` to Vercel.
2. **Test coupling on `docs/architecture/editions-feature-map.md` (`PROJ/guides/editions-feature-map.md`):** `sdk/src/product/editions.test.ts` reads `docs/architecture/editions-feature-map.md` directly and asserts row-for-row equality with `EDITION_FEATURES`. When the orchestrator deletes `docs/` after uploading staged docs to 876 Projects, update or retire that test so CI does not fail.
3. **Vocabulary reference generators (`docs/projects/modern-work-vocabulary/terminology.md`, `docs/projects/software-vocabulary.md`):** Both `generated` files are emitted by standalone scripts (`scripts/generate-projects-vocabulary.ts` and `scripts/generate-software-vocabulary.ts`) rather than one of the 9 Phase 6 `DOC_GENERATOR_NAMES`. Decide whether to add a `vocabulary` collector/publisher to `docs.collect_reference`, upload their generated tables via a release script, or rely on `typedoc` over `sdk/src/vocabulary.ts` and `sdk/src/software-vocabulary.ts`.
4. **Pending OAuth server endpoints for `eight76 connect` (`PROJ/guides/connect-a-harness.md`, `PROJ/internals/agent-connect-oauth.md`):** While the CLI OAuth client (`cli/src/integration/connect.ts`, `connect-oauth.ts`, `credentials.ts`) is shipped, none of the server endpoints (`/.well-known/oauth-authorization-server`, `/connect`, `/authorize`, `/token`, `/device`) exist yet in `apps/api/` or `src/app/`. Decide whether to publish the `connect-a-harness` quickstart immediately with the rollout callout or wait until the server OAuth endpoints land.
5. **Missing `operations` key in `sdk/src/docs-templates.ts` (`PROJ/internals/progressive-docs-engine.md`):** `src/features/docs/docs-layers.ts` maps all 12 existing `DOCS_SET_KEYS` plus forward-compatible `'operations'` into the 4 layers (`guides`, `reference`, `internals`, `operations`), while `sdk/src/docs-templates.ts` still defines 12 `DOCS_SET_KEYS` (placing `runbook` in `guides` and `job` in `internals`). Confirm when `DOCS_SET_KEYS` in `sdk/src/docs-templates.ts` should add `'operations'` so API catalog placement and reader layers align 1:1.
6. **`deploy/` container packaging reference (`PROJ/guides/editions-feature-map.md`):** `EDITION_FEATURES` (`sdk/src/product/editions.ts`) lists `self-host-packaging` owned by `deploy/, PR #108` ("Docker images and Compose stack"), but `deploy/` currently contains only `876-hosted.env.example`. Confirm whether Docker/Compose files were moved, reverted, or are pending a follow-up PR.
7. **`noPlanDataTreatment` wiring in execution policy (`PROJ/internals/execution-rules-engine.md`):** `apps/api/src/modules/delivery/delivery.execution-policy-service.ts` still wires `defaultDeps = { plans: noPlanDataTreatment }`, so `AiPlan.trainsOnInputsByDefault` is not consulted as a fallback when `Account.trainsOnInputs` is unset. Confirm whether to wire the live `AiPlan` repository as `PlanDataTreatmentSource` or keep explicit per-Account flags mandatory.
