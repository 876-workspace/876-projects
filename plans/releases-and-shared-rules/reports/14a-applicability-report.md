# Phase 14a — Project & Repository Applicability Report

## 1. Result

Implemented Phase 14a applicability scoping (`projects`, `repositories`), promotion, applicability patching, Running Brief Snapshot guidance pinning (D13), size statistics and advisory warning threshold (`guidance.ruleSizeWarning`, D19), remote URL normalization/detection, and shared-rule formatting across `@876/projects` (`sdk`), `@876/projects-api` (`apps/api`), and `@876/projects-mcp` (`mcp`).

- **SDK (`@876/projects`):** Full test suite passed (`217` files, `2100` tests); ESLint passed with `0` errors and `0` warnings across all 10 changed/added SDK files.
- **MCP (`@876/projects-mcp`):** Full test suite passed (`81` files, `793` tests); ESLint passed with `0` errors and `0` warnings across all 4 changed MCP files; `tsc --noEmit` reported `0` errors in Phase 14a files and exited `2` due solely to 1 pre-existing error in untouched `src/handlers.delivery.test.ts:1616:7`.
- **API (`@876/projects-api`):** Targeted guidance and delivery brief-snapshot suites passed all runnable tests (`7` files / `93` tests passed, `1` file / `11` tests skipped in `guidance.integration.test.ts` which requires PostgreSQL). Full non-DB API test run completed `420` passed, `47` skipped, and `4` pre-existing failing files (`8` failing tests total); ESLint across all 17 changed/added API files passed with `0` errors and `1` pre-existing warning (`retrieveSession` in `guidance.service.ts:36`).
- **Database integration tests & host `tsc`:** `guidance.integration.test.ts` / `test:delivery-db` could not run here (no local PostgreSQL instance on `127.0.0.1:55438`); host `tsc` for root, app, `sdk`, and `apps/api` was not run per sandbox OOM constraints in `00-shared-rules.md`.

No git commits, pushes, merges, or deployments were performed.

---

## 2. Changes

### `sdk/` (`@876/projects`)
- [sdk/src/types/guidance.ts](file:///root/projects/876-projects/sdk/src/types/guidance.ts) — Added `projects` and `repositories` arrays to `guidanceApplicabilitySchema` and `guidanceResponseApplicabilitySchema`; added `guidanceStatsSchema`, `guidanceResolvedSourceSchema`, `computeGuidanceStats`, and `guidancePatchApplicabilityInputSchema`; extended `guidanceRevisionSchema` with `stats`, `guidanceResolveInputSchema` with `repository` (marked with `TODO(guidance)`), `resolvedGuidanceSchema` with `source`, `stats`, and `large`, and `guidanceResolveResultSchema` with `stats`.
- [sdk/src/guidance/digest.ts](file:///root/projects/876-projects/sdk/src/guidance/digest.ts) — Updated `guidanceRevisionFingerprint` to hash non-empty `projects` and `repositories` applicability fields while omitting empty `[]` so existing seed digests remain unchanged.
- [sdk/src/guidance/resolver.ts](file:///root/projects/876-projects/sdk/src/guidance/resolver.ts) — Added `repositoryId` to `GuidanceScopes` and `ruleSizeWarningLines` (default `400`) to `ResolveGuidanceOptions`; added `matchesTargetScopes` (AND semantics across `projects` and `repositories` on non-`system` scopes; ignored on `system`); attached `source: { scope, shared, revision }`, per-item `stats` + `large`, and aggregated `result.stats`.
- [sdk/src/preferences/definitions.ts](file:///root/projects/876-projects/sdk/src/preferences/definitions.ts) — Added `'guidance'` (`'Shared rules'`) to `PreferenceGroup` and `PREFERENCE_GROUP_LABELS`.
- [sdk/src/preferences/catalog.ts](file:///root/projects/876-projects/sdk/src/preferences/catalog.ts) — Added advisory `guidance.ruleSizeWarning` preference (`default: 400`, `agentVisible: false`, with `TODO(guidance)` label and description).
- [sdk/src/resources/guidance.ts](file:///root/projects/876-projects/sdk/src/resources/guidance.ts) — Added `promote`, `patchApplicability`, `assignProjects`, and `assignRepositories` methods to `createGuidanceResource`.
- [sdk/src/types/guidance.test.ts](file:///root/projects/876-projects/sdk/src/types/guidance.test.ts), [sdk/src/guidance/resolver.test.ts](file:///root/projects/876-projects/sdk/src/guidance/resolver.test.ts), [sdk/src/preferences/catalog.test.ts](file:///root/projects/876-projects/sdk/src/preferences/catalog.test.ts), and [sdk/src/resources/guidance.test.ts](file:///root/projects/876-projects/sdk/src/resources/guidance.test.ts) (new) — Added unit tests for applicability schemas, D19 stats computation, multi-scope Project + Repository resolution, `ruleSizeWarningLines`, preference catalog entry, and SDK client resource methods.

### `apps/api/` (`@876/projects-api`)
- [apps/api/src/http/errors.ts](file:///root/projects/876-projects/apps/api/src/http/errors.ts) — Added `'projects/guidance-slug-taken'` (`httpStatus: 409`, message: `'A shared rule named {slug} already exists. Open it and add this Project to it instead.'`).
- [apps/api/src/http/internal-auth.ts](file:///root/projects/876-projects/apps/api/src/http/internal-auth.ts) — Allowed `'guidance.draft'` internal auth scope on `/guidance/:guidanceId/promote` and `/guidance/:guidanceId/applicability`.
- [apps/api/src/modules/preferences/preferences.service.ts](file:///root/projects/876-projects/apps/api/src/modules/preferences/preferences.service.ts) — Updated `resolveForProject` to accept `projectId: string | undefined` and skip the `leadTeamId` lookup when `projectId` is undefined.
- [apps/api/src/modules/guidance/guidance.remote-url.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.remote-url.ts) (new) & [apps/api/src/modules/guidance/guidance.instruction-archive.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.instruction-archive.ts) — Extracted pure `normalizeRemoteUrl` helper (strips credentials and scheme, lower-cases host, strips `.git` and trailing slashes before/after `.git`) and re-exported it from `guidance.instruction-archive.ts`.
- [apps/api/src/modules/guidance/guidance.routes.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.routes.ts) & [apps/api/src/modules/guidance/guidance.controller.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.controller.ts) — Added `POST /guidance/:guidanceId/promote` (`201`) and `PATCH /guidance/:guidanceId/applicability` (`200`), both requiring `guidance.draft` permission.
- [apps/api/src/modules/guidance/guidance.repository.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.repository.ts) — Updated revision serialization to attach `stats` only when `{ published: true }` (`revisions`, `retrieveRevision`, `retrieveRevisionById`, `published`, `entriesForRevisionIds`); added `retrieveById`, `promote`, `resolveRepositoryId`, `briefSnapshotForExecution`, and `entriesForRevisionIds`.
- [apps/api/src/modules/guidance/guidance.service.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.service.ts) — Rejected non-empty `projects` or `repositories` on `system` scope in `validateRevisionForArtifact` (`'projects/guidance-scope-invalid'`); wired `repository` ID/URL resolution into `scopesFor`, `guidance.ruleSizeWarning` preference into `resolveGuidance`, and Brief snapshot revision pinning (`briefSnapshotForExecution` + `entriesForRevisionIds`) into `resolve`; implemented `promote` (with `409 projects/guidance-slug-taken` handling) and `patchApplicability`; added `optionalRepoFn` guard for partial test mocks.
- [apps/api/src/modules/delivery/delivery.brief-snapshot.ts](file:///root/projects/876-projects/apps/api/src/modules/delivery/delivery.brief-snapshot.ts), [apps/api/src/modules/delivery/delivery.plan-service.ts](file:///root/projects/876-projects/apps/api/src/modules/delivery/delivery.plan-service.ts), & [apps/api/src/modules/delivery/delivery.execution-service.ts](file:///root/projects/876-projects/apps/api/src/modules/delivery/delivery.execution-service.ts) — Added `mergeSnapshotGuidance`; snapshotted applicable published guidance during `takeBriefSnapshot`; preserved Brief creation pins in `joinBriefAttempt`.
- [apps/api/src/modules/guidance/guidance.repository.test.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.repository.test.ts) (new), [apps/api/src/modules/guidance/guidance.service.test.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.service.test.ts), [apps/api/src/modules/guidance/guidance.permissions.test.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.permissions.test.ts), [apps/api/src/modules/guidance/guidance.instruction-archive.test.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.instruction-archive.test.ts), & [apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts](file:///root/projects/876-projects/apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts) — Added/updated tests covering repository stats/promotion/URL resolution/snapshot pinning, Scenario A 4-project + repository URL resolution, slug collision `409`, `patchApplicability`, Brief snapshot pinning after assignment changes, and D19 size stats + `guidance.ruleSizeWarning` threshold.

### `mcp/` (`@876/projects-mcp`)
- [mcp/src/project-source-observation.ts](file:///root/projects/876-projects/mcp/src/project-source-observation.ts) — Exported `readOriginRemoteUrl(directory = process.cwd())` (1s git timeout, returns `undefined` on error); fixed `remoteIdentity` SCP regex via `hasScheme` check so URLs like `https://github.com/acme/repo.git` are not misparsed as SCP host `"https"`; removed `process.env.INIT_CWD` fallback so `process.cwd()` is used consistently.
- [mcp/src/guidance-tools.ts](file:///root/projects/876-projects/mcp/src/guidance-tools.ts) — Forwarded `repository` from `readOriginRemoteUrl()` when omitted; annotated shared-rule list items with ``" — ${g.name} (shared, revision ${g.source.revision})"``; recomputed top-level `stats` after feature filtering.
- [mcp/src/project-source-observation.test.ts](file:///root/projects/876-projects/mcp/src/project-source-observation.test.ts) & [mcp/src/guidance-tools.test.ts](file:///root/projects/876-projects/mcp/src/guidance-tools.test.ts) — Added unit tests for `readOriginRemoteUrl`, SCP vs scheme URL parsing in `remoteIdentity`, shared-rule formatting, `repository` forwarding, and post-filter stats recomputation.

---

## 3. Checks

| Check | Status | Command | Observed Outcome |
| --- | --- | --- | --- |
| SDK tests | `observed` | `pnpm --filter @876/projects test` | Passed: `217` files passed (`217`), `2100` tests passed (`2100`). |
| MCP tests | `observed` | `pnpm --filter @876/projects-mcp test` | Passed (uncontended): `81` files passed (`81`), `793` tests passed (`793`). |
| API targeted guidance + brief snapshot tests | `observed` | `pnpm --filter @876/projects-api exec vitest run src/modules/guidance/ src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts` | Passed runnable tests: `7` passed, `1` skipped (`8` files); `93` passed, `11` skipped (`104` tests). Skipped file is `guidance.integration.test.ts` (`PROJECTS_DELIVERY_DB_TESTS` / Postgres). |
| API full non-DB tests | `observed` | `pnpm --filter @876/projects-api test` | Exited `1`: `420` files passed, `47` skipped, `4` failed (`471`); `5271` tests passed, `356` skipped, `8` failed (`5635`). All 4 failing files (`providers.test.ts`, `client-compatibility.test.ts`, `module-boundaries.test.ts`, `preferences.service.test.ts`) reflect pre-existing suite drift or stale counts (see Section 6). |
| MCP typecheck | `observed` | `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Exited `2` with `1` pre-existing error in untouched `src/handlers.delivery.test.ts:1616:7` (`'docsTier1Gate' does not exist in type ...`). `0` errors in any Phase 14a-modified MCP file. |
| Changed-files ESLint (SDK) | `observed` | `(cd sdk && ../node_modules/.bin/eslint src/guidance/digest.ts src/guidance/resolver.ts src/guidance/resolver.test.ts src/preferences/catalog.ts src/preferences/catalog.test.ts src/preferences/definitions.ts src/resources/guidance.ts src/resources/guidance.test.ts src/types/guidance.ts src/types/guidance.test.ts)` | Exited `0` (`0` errors, `0` warnings). Note: package-wide `pnpm --filter @876/projects lint` (`eslint .`) fails on pre-existing errors/warnings in untouched SDK files. |
| Changed-files ESLint (MCP) | `observed` | `(cd mcp && ../node_modules/.bin/eslint src/guidance-tools.ts src/guidance-tools.test.ts src/project-source-observation.ts src/project-source-observation.test.ts)` | Exited `0` (`0` errors, `0` warnings). Note: package-wide `pnpm --filter @876/projects-mcp lint` (`eslint src`) fails on 6 pre-existing issues in untouched MCP files. |
| Changed-files ESLint (API) | `observed` | `(cd apps/api && ./node_modules/.bin/eslint --config eslint.config.mjs src/http/errors.ts src/http/internal-auth.ts src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts src/modules/delivery/delivery.brief-snapshot.ts src/modules/delivery/delivery.execution-service.ts src/modules/delivery/delivery.plan-service.ts src/modules/guidance/guidance.controller.ts src/modules/guidance/guidance.instruction-archive.test.ts src/modules/guidance/guidance.instruction-archive.ts src/modules/guidance/guidance.permissions.test.ts src/modules/guidance/guidance.remote-url.ts src/modules/guidance/guidance.repository.test.ts src/modules/guidance/guidance.repository.ts src/modules/guidance/guidance.routes.ts src/modules/guidance/guidance.service.test.ts src/modules/guidance/guidance.service.ts src/modules/preferences/preferences.service.ts)` | Exited `0` (`0` errors, `1` pre-existing warning at `src/modules/guidance/guidance.service.ts:36:10` `'retrieveSession' is defined but never used`). |
| API DB integration tests | `could-not-run-here` | `pnpm --filter @876/projects-api test:delivery-db` / `guidance.integration.test.ts` (`PROJECTS_DELIVERY_DB_TESTS=1`) | PostgreSQL is not running (`127.0.0.1:55438` connection refused) and `pg_isready` / `docker` are unavailable in this environment. |
| Root / App / SDK / API host `tsc` | `not-run` | — | Skipped per `00-shared-rules.md` constraint (running host `tsc` on root/app/`apps/api`/`sdk` OOMs in this sandbox). |

---

## 4. Deviations

1. **Dynamic D19 `stats` on published revisions in `guidance.repository.ts`:** Rather than adding a persisted `stats` column and Prisma migration to `GuidanceRevision` (which is guarded by `guidance_revision_immutable` triggers and could not be migrated/tested against a live DB here), `guidance.repository.ts` computes `stats` via `computeGuidanceStats(bodyMarkdown)` when reading published revisions (`{ published: true }`). This leaves `guidance.prisma` untouched and preserves the exact wire/API response contract while keeping draft revisions `stats`-free.
2. **Optional repository export guard (`optionalRepoFn`) in `guidance.service.ts`:** Existing API test suites (e.g., model guidance and archive tests) strictly mock `./guidance.repository.js` without Phase 14a's new exports (`resolveRepositoryId`, `briefSnapshotForExecution`, `entriesForRevisionIds`). `guidance.service.ts` uses `optionalRepoFn` so pre-existing Vitest mock proxies do not throw on property access.

---

## 5. `TODO(guidance)`

Three new `TODO(guidance)` placeholders were introduced where copy was not provided in `plans/releases-and-shared-rules/guidance/`:

1. [sdk/src/types/guidance.ts:389](file:///root/projects/876-projects/sdk/src/types/guidance.ts#L389) — `'TODO(guidance): Description for optional repository parameter (remote URL or Repository id) on guidance_resolve.'` (purpose: MCP/SDK parameter description on `guidanceResolveInputSchema.repository`).
2. [sdk/src/preferences/catalog.ts:417](file:///root/projects/876-projects/sdk/src/preferences/catalog.ts#L417) — `label: 'TODO(guidance): Rule size warning label for guidance.ruleSizeWarning'` (purpose: human-readable UI label for `guidance.ruleSizeWarning`).
3. [sdk/src/preferences/catalog.ts:419](file:///root/projects/876-projects/sdk/src/preferences/catalog.ts#L419) — `'TODO(guidance): Description for guidance.ruleSizeWarning preference (advisory line count threshold, default 400).'` (purpose: human-readable preference description for `guidance.ruleSizeWarning`).

---

## 6. Findings

- **Bugs caught and fixed during Phase 14a verification:**
  1. `mcp/src/project-source-observation.ts` (`remoteIdentity`): The SCP git remote regex previously matched scheme-prefixed URLs such as `https://github.com/acme/repo.git` as `host = 'https'`, `path = '//github.com/acme/repo'`. Guarded SCP matching with `hasScheme` (`^[a-zA-Z][a-zA-Z0-9+.-]*://`) and non-slash SCP path matching, and removed the `process.env.INIT_CWD` fallback in `readOriginRemoteUrl` so `process.cwd()` is always respected.
  2. `apps/api/src/http/errors.ts`: Added `'projects/guidance-slug-taken'` with explicit `httpStatus: 409` so `isProjectsError` and REST controllers surface HTTP `409 Conflict` instead of falling back to `500`.
- **Pre-existing issues observed (left untouched):**
  1. `mcp/src/handlers.delivery.test.ts:1616:7` fails `tsc --noEmit` (`'docsTier1Gate' does not exist in type ...`).
  2. `apps/api` full test suite has 4 pre-existing failing test files:
     - `src/configuration/providers.test.ts` (1 failure): expects 6 local provider keys (`preferencePolicy` and `runtimeFeatures` were added previously).
     - `src/http/middleware/client-compatibility.test.ts` (2 failures): asserts legacy `'eight76 mcp sync'` error string and `<` exclusion.
     - `src/modules/__tests__/module-boundaries.test.ts` (3 failures): untouched offenders `/delivery/delivery.context-service.ts`, `/plans/index.ts`, and `/software/software.repository.ts`.
     - `src/modules/preferences/preferences.service.test.ts` (2 failures): hardcodes `toHaveLength(28)` on `preferenceDefinitions`, which already held `32` entries prior to Phase 14a (`33` after adding `guidance.ruleSizeWarning`).
  3. Vitest concurrency contention: running `sdk`, `mcp`, and `api` Vitest suites concurrently on this host caused sporadic 5s test timeouts in `mcp`; running heavy suites sequentially resolved all timeouts cleanly.
