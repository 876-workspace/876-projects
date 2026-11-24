# Phase 2 Report: Documentation publishes, and every project shows in the docs hub

- **Brief**: `02-docs-publish-and-show` (`impbrf_2c87638c546c46cf9441c2fb4d8acc6a`)
- **Execution**: `agex_d8e8547081ed4d1984016f4f1c122790`
- **Issues**: `PROJ-130`, `PROJ-135`, `PROJ-137` (under `PROJ-132`, Run 1)
- **Branch**: `feature/software-understanding`

## Outcome

Implemented and verified all 8 code and UI work items for Phase 2 across `sdk/`, `apps/api/`, `mcp/`, and the Next.js web app (`src/`), including real PostgreSQL constraint and reader-visibility tests (`pnpm test:api:docs-db`: 46/46 passing) and real Chromium browser tests across desktop/phone and light/dark themes (`vitest.docs-browser.config.ts`: 4/4 passing plus screenshot inspection).

One hostbox-data handoff item remains for the orchestrator: enumerating the 10 existing path-titled pages currently stored in hostbox `projects_cloud` for Phase 10, because workers are prohibited from connecting to hostbox or Neon (`briefs/00-shared-rules.md`). A read-only SQL query and exact backfill command are provided under **Not done** and **Notes for the orchestrator**.

## Work performed

1. **Refusal actor type & real Postgres constraint test (`PROJ-130`)**:
   - Fixed `recordRefusal` in `apps/api/src/modules/docs/docs.units.repository.ts` to write `actorType: 'agent'` instead of `'execution'`, satisfying Postgres `CHECK (actor_type IN ('user','agent','system'))` on `projects_activity_events`.
   - Added a real PostgreSQL integration test in `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts` verifying that refused units return structured findings instead of rolling back with a constraint error, insert `actor_type = 'agent'` activity rows, escalate on the second refusal, and stay strictly tenant-isolated across a second organization.

2. **Documentation-Brief worker `docs.write` within scope**:
   - Added `briefKind`, `briefScopePaths`, and `briefForbiddenPaths` to `delegationTokenClaimsSchema` (`sdk/src/types.ts`), populated during `verifyDelegationToken` (`apps/api/src/modules/delivery/delivery.delegation-service.ts`), and carried onto `DelegationPrincipal` (`mcp/src/principal.ts`).
   - Added shared path-scope matching (`matchesBriefScopeSpec`, `isPathWithinBriefScope`) in `sdk/src/agent-authority.ts` enforcing `scopePaths`, `forbiddenPaths`, globs, and path-traversal rejection.
   - Authorized `POST /projects/:projectId/docs/units` in `apps/api/src/modules/delivery/delivery.worker-authorization.ts` for workers whose Brief has `kind === 'documentation'`, strictly bounded to the granted project (supporting project key resolution), their own `executionId`, and every unit's `sources[].path` within Brief scope; also authorized project-scoped docs reads/checks (`docs/check`, `docs/gaps`, `docs/pages`, `docs/catalog`, `docs/search`). Non-documentation workers and destructive docs routes (`docs.delete`, `docs.archive`, `docs.restore`) remain denied.
   - Allowed `docs.write` in `mcp/src/authorization.ts`, `mcp/src/tool-authorization.ts`, and `mcp/src/docs-unit-tools.ts` for documentation-Brief workers with matching MCP-side project and path-scope checks while keeping non-documentation worker policy unchanged.

3. **Docs hub shows every readable project with reader/maintainer split (`PROJ-135`)**:
   - Updated `src/app/(app)/docs/page.tsx` to resolve `canMaintain = canAccess(access, 'docs.maintain')` and pass it to `DocsHubData`.
   - Updated `src/features/docs/components/docs-hub-data.tsx` to paginate through readable projects (`startingAfter`), render every readable project whose catalog loads (projects with pages first, then empty projects), and fetch maintainer-only missing diagnostics (`projects.docs.gaps` and `projects.projects.docsReadiness`) exclusively when `canMaintain` is true.
   - Updated `src/features/docs/components/docs-project-block.tsx` so projects with no visible pages render their heading and `"No pages yet"`, never inventing pages, empty categories (`Start here`, `Reference`, `Internals`), or work-tracking descriptions; maintainers additionally see concrete missing counts/status plus `Maintain` and `Create page` links.

4. **Docs configuration on project creation & one-time idempotent backfill**:
   - Added `ensureDefaultProjectConfig` and `backfillMissingProjectConfigs` in `apps/api/src/modules/docs/docs.project-config.repository.ts` (re-exported from `apps/api/src/modules/docs/index.ts`).
   - Wired `projects.repository.ts:create` to create a default `projects_docs_project_configs` row atomically inside the project-creation transaction.
   - Updated `apps/api/src/modules/docs/docs.project-config.ts:getProjectConfig` so a newly created default row with `archetypes: []` still infers archetypes from software capabilities/entities, while any explicit saved configuration (`archetypes.length > 0`) is returned untouched.
   - Added idempotent CLI backfill script `apps/api/src/scripts/backfill-docs-project-config.ts` (dry-run by default; `--apply` to write; optional `--tenant <tenantId>`). Uses UUIDv7 via `generateId('docsProjectConfig')` and `createMany({ skipDuplicates: true })`; never modifies existing configs or pages.

5. **Published `docs.write` pages readable without manual entity edits**:
   - Removed the `reviewState: 'accepted'` gate from `READER_PAGE_INCLUDING_ARCHIVED` in `apps/api/src/modules/docs/docs.reads.repository.ts` while keeping `docDepth: { in: ['outline', 'documented'] }` and `publishedRevisionId: { not: null }`. Because `docs.write` raises the owning entity's `docDepth` to `'documented'` while preserving `reviewState: 'proposed'`, published unit pages on `docs.init` entities are now immediately readable in navigation, detail, catalog, search, and the Docs hub.
   - Updated `apps/api/src/modules/docs/docs.approval.repository.ts:approvePending` to also call `advanceUnitEntityDocDepth` when approving a pending revision, so pages published under `docs.approval = 'on'` become immediately readable upon approval too.

6. **Refuse path-like titles with a teaching message (`PROJ-137`)**:
   - Extended `DW-06e` in `apps/api/src/modules/docs/docs.content-contracts.ts` to refuse file and folder path titles (relative prefixes `./`, `../`, Windows backslashes, common repository roots like `apps/`, `packages/`, `src/`, `mcp/`, `sdk/`, `cli/`, `features/`, `modules/`, multi-segment `a/b/c` paths, file names with code/config extensions while exempting dotted product names like `Next.js` / `Node.js`, and whole-title lowercase slash-paths like `billing/invoices` while exempting plain pairs like `Read/write permissions`, `CI/CD`, `HTTP/2`, `OAuth/OIDC`) across **all** unit kinds including `module`, `symbol`, and `runbook`.
   - Emits a teaching error message explaining why a path is not a title, giving a kind-appropriate example, and directing the writer to place paths in `sources`.

7. **`docs_gap.list` returns entity, name, kind, and reason**:
   - Updated `apps/api/src/modules/docs/docs.gaps.ts` to select `softwareEntity.name`, compute a clear human-readable `reason` for every gap (`missing`, `stub`, `stale`, `incomplete`), and emit `entityName` and `reason` on every `DocsGap`.
   - Updated `sdk/src/types/docs-progressive.ts` (`docsGapSchema`) to require `entityName` and `reason`.
   - Updated `mcp/src/docs-unit-tools.ts` (`formatDocsGaps`) and `mcp/src/gateway/projection.ts` (`KEEP`, `isRecord`, `recordLine`) so `projects_read(resource: "docs_gap", action: "list")` preserves `entityId`, `entityKey`, `entityName`, `kind`, `state`, and `reason` in summary view and reports the real record count instead of `0 record(s)`.

8. **`projects_context` applies `.876/project.json` and reports organization mismatch**:
   - Updated `mcp/src/gateway/context.ts` to compare `manifest.organization` against `deps.config.organizationId`. When mismatched, `projects_context` refuses to apply the foreign `manifest.project`, sets `repoContract: 'stale'`, surfaces the mismatch in `Project`/`Docs` when no other project is active, and always appends an explicit `Warning:` notice even when a Brief or `PROJECTS_PROJECT_ID` supplies the project.
   - Aligned `mcp/src/guidance-tools.ts` (`resolveAssignmentGuidance`) and `mcp/src/agent-session-tools.ts` (`session.start`) with the same organization-match check. Did not edit `.876/project.json` (orchestrator owns manifest updates).

## Changes

### SDK
- `sdk/src/agent-authority.ts` — added `matchesBriefScopeSpec` and `isPathWithinBriefScope`.
- `sdk/src/agent-authority.test.ts` — added unit tests for `isPathWithinBriefScope`.
- `sdk/src/types.ts` — added optional `briefKind`, `briefScopePaths`, `briefForbiddenPaths` to `delegationTokenClaimsSchema`.
- `sdk/src/types/docs-progressive.ts` — added `entityName` and `reason` to `docsGapSchema`.
- `sdk/src/types/docs.test.ts` — updated `docsGapsResultSchema` test fixture.

### API
- `apps/api/src/modules/docs/docs.units.repository.ts` — fixed refusal event `actorType` to `'agent'`.
- `apps/api/src/modules/docs/docs.reads.repository.ts` — removed `reviewState: 'accepted'` filter from `READER_PAGE_INCLUDING_ARCHIVED`.
- `apps/api/src/modules/docs/docs.approval.repository.ts` — called `advanceUnitEntityDocDepth` after `publishRevision` in `approvePending`.
- `apps/api/src/modules/docs/docs.project-config.repository.ts` — added `ensureDefaultProjectConfig` and `backfillMissingProjectConfigs`.
- `apps/api/src/modules/docs/docs.project-config.ts` — preserved archetype inference when a default row has empty `archetypes`.
- `apps/api/src/modules/docs/docs.content-contracts.ts` — added file/folder path detection and teaching error message to `DW-06e` for all unit kinds.
- `apps/api/src/modules/docs/docs.gaps.ts` — selected `softwareEntity.name` and added `entityName` + `reason` to every `DocsGap`.
- `apps/api/src/modules/docs/index.ts` — exported `ensureDefaultProjectConfig` and `backfillMissingProjectConfigs`.
- `apps/api/src/modules/projects/projects.repository.ts` — called `ensureDefaultProjectConfig` in `create`.
- `apps/api/src/modules/delivery/delivery.delegation-service.ts` — attached `briefKind`, `briefScopePaths`, `briefForbiddenPaths` in `verifyDelegationToken`.
- `apps/api/src/modules/delivery/delivery.worker-authorization.ts` — authorized documentation-Brief workers for scoped `POST /projects/:projectId/docs/units`, plus project-scoped docs reads/checks and key-based project matching.
- `apps/api/src/scripts/backfill-docs-project-config.ts` — added one-time idempotent backfill script.
- `apps/api/src/modules/docs/__tests__/docs.units.repository.test.ts` — asserted `actorType: 'agent'` on refusal events.
- `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts` — added real Postgres tests for refusal constraint/escalation/tenant isolation, proposed-stub entity publication & approval readability/tenant isolation, project creation config + idempotent backfill/tenant isolation, path-title refusal findings; updated 3 stale pre-D03/D09 fixtures so the full DB suite passes cleanly.
- `apps/api/src/modules/docs/__tests__/docs.reads.repository.test.ts` — updated `READER_WHERE` snapshot.
- `apps/api/src/modules/docs/__tests__/docs.lint-docs-unit.test.ts` — added path-title refusal and non-false-positive tests.
- `apps/api/src/modules/docs/__tests__/docs.gaps.test.ts` — asserted `entityName` and `reason` on computed gaps.
- `apps/api/src/modules/docs/__tests__/docs.gaps.routes.test.ts` — updated route test fixtures with `entityName` and `reason`.
- `apps/api/src/modules/docs/__tests__/docs.project-config.test.ts` — added test for archetype inference with an empty default row.
- `apps/api/src/modules/delivery/__tests__/delivery.delegation.test.ts` — added test for Brief claims on `verifyDelegationToken`.
- `apps/api/src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts` — added documentation-Brief worker `docs.write` scope/denial tests.

### MCP
- `mcp/src/principal.ts` — propagated `briefKind`, `briefScopePaths`, `briefForbiddenPaths` on `DelegationPrincipal`.
- `mcp/src/authorization.ts` — added `isDocumentationBriefWorker`.
- `mcp/src/tool-authorization.ts` — allowed `docs.write` at tool policy level for documentation-Brief workers.
- `mcp/src/docs-unit-tools.ts` — enforced project and path scope for documentation-Brief workers in `docs.write`; formatted `entityName` and `reason` in `formatDocsGaps`.
- `mcp/src/gateway/projection.ts` — preserved `entityId`, `entityKey`, `entityName`, `kind`, `unitKey`, `suggestedUnitKey`, `reason` in summary projection and formatted gap records cleanly with accurate counts.
- `mcp/src/gateway/context.ts` — checked `.876/project.json` organization against `deps.config.organizationId` and reported mismatches explicitly.
- `mcp/src/guidance-tools.ts` — enforced manifest organization match in `resolveAssignmentGuidance`.
- `mcp/src/agent-session-tools.ts` — rejected mismatched manifest organization in `session.start`.
- `mcp/src/docs-unit-tools.test.ts` — updated gap formatting assertions and added documentation-Brief worker `docs.write` scope tests.
- `mcp/src/gateway/read.test.ts` — added gateway `docs_gap.list` summary projection test.
- `mcp/src/gateway/context.test.ts` — added manifest organization mismatch tests (with and without env project).

### Web & Browser Verification
- `src/app/(app)/docs/page.tsx` — passed `canMaintain` to `DocsHubData`.
- `src/features/docs/components/docs-hub-data.tsx` — listed every readable project, paginated via `startingAfter`, and fetched missing diagnostics only when `canMaintain` is true.
- `src/features/docs/components/docs-project-block.tsx` — rendered empty project block with name, `"No pages yet"`, and maintainer-only missing details/links.
- `src/app/(app)/docs/page.test.tsx` — verified reader (`canMaintain: false`) and maintainer (`canMaintain: true`) wiring.
- `src/features/docs/components/docs-hub-data.test.tsx` — verified all readable projects render, reader hides maintainer text and skips maintainer APIs, maintainer shows missing summary and links.
- `src/features/docs/components/docs-catalog-ui.test.tsx` — updated empty `DocsProjectBlock` test.
- `src/app/(app)/projects/[projectId]/docs/maintain/_components/entity-coverage.test.tsx` — updated `DocsGap` fixture with `entityName` and `reason`.
- `src/features/docs/components/docs-hub.browser.test.tsx` — added headless Chromium browser test covering desktop/phone × light/dark for full and empty projects in reader and maintainer modes.
- `vitest.docs-browser.config.ts` — added Vitest Playwright Chromium config for `docs-hub.browser.test.tsx`.

## How it works now

- **Refusals**: Refusing a unit during `docs.write` inserts a `projects_activity_events` row with `actor_type = 'agent'` (satisfying the Postgres CHECK constraint) and returns the refusal findings in `errors[].findings` without rolling back valid sibling units; a second refusal of the same unit in the same Execution records `docs.unit-escalated` and returns the escalation line.
- **Documentation workers**: When a worker's Execution points to a `documentation` Brief, `verifyDelegationToken` attaches `briefKind`, `briefScopePaths`, and `briefForbiddenPaths`. Both MCP (`docs.write`) and the API (`POST /projects/:projectId/docs/units`) allow the write only when the target project matches the worker's grant, `executionId` matches the worker, and every unit source path is within `scopePaths` and outside `forbiddenPaths`.
- **Immediate readability**: `docs.write` (and `approvePending` when `docs.approval = 'on'`) raises the owning entity's `docDepth` to `'documented'` while preserving `reviewState: 'proposed'`, and reader queries no longer filter on `reviewState = 'accepted'`. Published pages appear immediately in navigation, detail, catalog, search, and the hub.
- **Project docs config**: Every new project receives a default `projects_docs_project_configs` row in the same transaction; `getProjectConfig` still infers archetypes until an explicit non-empty archetype set is saved. Existing projects without a row can be backfilled once and idempotently with `src/scripts/backfill-docs-project-config.ts --apply`.
- **Path-titled pages**: `DW-06e` rejects URL paths, HTTP methods, and file/folder paths in `title` and `sidebarLabel` for every unit kind with a teaching message pointing to `sources`.
- **Gaps**: `docs_gap.list` computes and preserves `entityId`, `entityKey`, `entityName`, `kind`, `state`, and `reason` end-to-end across API, SDK, MCP tool, and gateway summary projection.
- **Manifest org check**: `projects_context` applies `.876/project.json` when its `organization` matches the caller's organization, and explicitly reports any organization mismatch (never silently applying the foreign project or silently ignoring the mismatch).
- **Docs hub**: Lists every readable project. Empty projects show only their linked name and `"No pages yet"` to readers (no maintainer text, no invented categories), while maintainers also see concrete missing gap/approval status and links to `Maintain` and `Create page`.

## Contracts & Decisions

- **Backfill implementation**: Implemented the one-time idempotent backfill as a TypeScript repository function (`backfillMissingProjectConfigs`) + CLI script (`apps/api/src/scripts/backfill-docs-project-config.ts`) using UUIDv7 (`generateId('docsProjectConfig')`) instead of a SQL migration, honoring `.agents/rules/database-schema.md` (UUIDv7 IDs, no `pg_uuidv7`) and `plans/software-understanding/runbook.md` ("Never more than one schema worker").
- **`docsGapSchema` extension**: Added required `entityName` and `reason` strings to `docsGapSchema` (`sdk/src/types/docs-progressive.ts`). All in-repo producers and test fixtures were updated.

## Verification

| Check | Command | Result | Status |
|---|---|---|---|
| SDK unit tests | `pnpm --filter @876/projects exec vitest run --maxWorkers=1 --no-file-parallelism src/agent-authority.test.ts src/types/docs.test.ts` (+ `src/resources/docs.test.ts` earlier: 53/53) | Pass (36/36; 53/53) | observed |
| API docs, projects & delivery unit tests | `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 --no-file-parallelism src/modules/docs/__tests__/docs.units.repository.test.ts src/modules/docs/__tests__/docs.reads.repository.test.ts src/modules/docs/__tests__/docs.lint-docs-unit.test.ts src/modules/docs/__tests__/docs.gaps.test.ts src/modules/docs/__tests__/docs.gaps.routes.test.ts src/modules/docs/__tests__/docs.project-config.test.ts src/modules/docs/__tests__/docs.unit-doc-depth.test.ts src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts src/modules/delivery/__tests__/delivery.delegation.test.ts src/modules/projects/__tests__/projects.test.ts` (final re-runs for modified auth & delegation tests: 30/30 and 31/31) | Pass (174/174 + 31/31) | observed |
| Real Postgres Docs DB suite | `PROJECTS_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/docs_test" PROJECTS_DIRECT_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/docs_test" pnpm --filter @876/projects-api exec prisma migrate deploy && pnpm test:api:docs-db` | Pass (6/6 files, 46/46 tests) | observed |
| MCP docs & gateway unit tests | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_RUN_ID -u PROJECTS_BRIEF_ID -u PROJECTS_PROJECT_ID -u PROJECTS_DELEGATION_TOKEN pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 --no-file-parallelism src/docs-unit-tools.test.ts src/gateway/read.test.ts src/gateway/context.test.ts src/gateway/security.test.ts src/gateway/defects.test.ts` (re-ran `src/docs-unit-tools.test.ts` after type fix: 21/21) | Pass (5/5 files) | observed |
| Web docs unit tests | `pnpm exec vitest run --maxWorkers=1 --no-file-parallelism "src/app/(app)/docs/page.test.tsx" src/features/docs/components/docs-hub-data.test.tsx src/features/docs/components/docs-catalog-ui.test.tsx src/features/docs/components/docs-data.test.tsx "src/app/(app)/projects/[projectId]/docs/maintain/_components/entity-coverage.test.tsx"` | Pass (5/5 files, 41/41 tests) | observed |
| Chromium browser hub matrix (desktop 1280×800 & phone 390×844, light & dark, reader & maintainer) | `pnpm exec vitest run --config vitest.docs-browser.config.ts` (+ visual inspection of captured PNG screenshots for desktop-light reader, desktop-dark maintainer, phone-dark reader, phone-light maintainer) | Pass (4/4 tests, zero overflow, zero maintainer text for readers) | observed |
| ESLint (changed Web files only) | `pnpm exec eslint "src/app/(app)/docs/page.tsx" "src/app/(app)/docs/page.test.tsx" "src/app/(app)/projects/[projectId]/docs/maintain/_components/entity-coverage.test.tsx" src/features/docs/components/docs-hub-data.tsx src/features/docs/components/docs-hub-data.test.tsx src/features/docs/components/docs-project-block.tsx src/features/docs/components/docs-catalog-ui.test.tsx src/features/docs/components/docs-hub.browser.test.tsx vitest.docs-browser.config.ts` | Pass (0 errors, 0 warnings) | observed |
| Database schema check | `pnpm check:database` | Pass (`ok`, 0 new violations) | observed |
| SDK typecheck | `NODE_OPTIONS="--max-old-space-size=3584" pnpm --filter @876/projects typecheck` | Pass (0 errors) | observed |
| MCP typecheck | `NODE_OPTIONS="--max-old-space-size=3072" pnpm --filter @876/projects-mcp typecheck` | Pass (0 errors) | observed |
| API typecheck (scoped to all 21 changed API files) | `NODE_OPTIONS="--max-old-space-size=3584" pnpm --filter @876/projects-api exec tsc --noEmit -p <scratch>/tsconfig.api-phase2.json` | 0 errors in all Phase 2 edited/added files (105 pre-existing errors in unrelated files; full `apps/api` `tsc --noEmit` hit V8 heap OOM at 3.5 GB and `eight76 heavy` daemon was unavailable) | observed |
| Web typecheck | `NODE_OPTIONS="--max-old-space-size=3584" pnpm exec tsc --noEmit` | 0 errors in all Phase 2 edited/added files (3 pre-existing errors in untouched `src/features/projects/components/activity-agent-logo.test.tsx`) | observed |
| Live `docs.check` workflow | `projects_workflow(name: "docs.check", input: { project: "PROJ", paths: [...] })` | Denied by pre-Phase-2 hostbox API (`project is outside the authorized scope` — the exact worker auth gap fixed in Item 2) | could-not-run-here |

## Not done

1. **List of the 10 existing hostbox path-titled pages for Phase 10**: Workers are barred from connecting to hostbox or Neon (`briefs/00-shared-rules.md`), and the read access requests filed for `PROJ-130`, `PROJ-135`, and `PROJ-137` (`dlar_e2e4cc4623d64a2e9d52392694029263`, `dlar_82b1addb85b84d0ea22ad800a69f9dbd`, `dlar_5ea19f44be974c3aa61fc783b0e694cd`) remained ungranted during this execution.
2. **Running the one-time docs config backfill on hostbox**: Must be run by the orchestrator against hostbox after merge/deploy.
3. **Live `docs.check` workflow on changed paths**: Blocked by pre-Phase-2 worker scope enforcement on hostbox (fixed in Item 2 of this diff).

## Notes for the orchestrator

1. **Pull the 10 existing path-titled pages from hostbox `projects_cloud` for Phase 10** (read-only SQL):
   ```sql
   SELECT p.key AS project_key, d.id, d.unit_key, d.unit_kind, d.title
   FROM projects_docs_pages d
   JOIN projects_projects p ON p.id = d.project_id
   WHERE d.archived_at IS NULL
     AND (
       d.title ~ '(^|[\s("''`])(\.{0,2}/|(?:apps|packages|src|lib|mcp|sdk|cli|features|modules|components|routes|services|pages|app|api|db|prisma|scripts|config)/)'
       OR d.title ~ '(^|[\s("''`])[\w.@-]+(/[\w.@-]+){2,}'
       OR d.title ~ '^\.?[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._-]*$'
       OR d.title ~ '\.(tsx?|jsx?|mjs|cjs|py|go|rb|rs|java|sql|prisma|ya?ml|json|toml|sh|md|mdx)\y'
     )
   ORDER BY p.key, d.title;
   ```
2. **Run the idempotent docs config backfill on hostbox** (dry-run first, then `--apply`):
   ```bash
   pnpm --filter @876/projects-api exec tsx src/scripts/backfill-docs-project-config.ts
   pnpm --filter @876/projects-api exec tsx src/scripts/backfill-docs-project-config.ts --apply
   ```
3. **Correct `.876/project.json` manifests** as planned: once this change ships, `projects_context` will flag any repository whose `.876/project.json` `organization` differs from the caller's organization.
4. **Rebuild agent tools (`pnpm agent-tools:build`)** after merging so the `eight76` CLI and MCP binaries pick up the SDK/MCP updates.
