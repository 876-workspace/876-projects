# Phase 15 — Guidance Sync, Standards Check, and Propose Upstream Report

## 1. Result

Implemented Phase 15 across `@876/projects-api` (`apps/api`), `@876/projects` (`sdk`), and `@876/agent-runtime` (`cli`): repository guidance endpoint (`GET /guidance/for-repository` with optional `channel=canary`), `standards-check` repository `Verification` schema/migration and `POST /repositories/:repositoryId/standards-checks`, `latestStandardsCheck` release readiness/publish lookup (`releases.requireStandardsCheck`), `POST /guidance/:guidanceId/proposals` (`guidance.draft`), SDK schemas/methods, and `eight76 guidance sync | check | diff` CLI commands with exact copy from `plans/releases-and-shared-rules/guidance/cli-text.md`.

- **API (`@876/projects-api`):** Targeted guidance and releases Vitest suites passed (`8` files, `112` tests passed). ESLint across all 12 modified/added API files exited `0` (`0` errors; `1` pre-existing warning on unused `retrieveSession` in `guidance.service.ts:41:10`). `prisma generate` (`node src/scripts/prisma-generate.mjs`) succeeded cleanly (`7.60s`). `node scripts/check-api-workspace.mjs` passed.
- **SDK (`@876/projects`):** Targeted guidance and verification Vitest suites passed (`8` files, `92` tests passed). ESLint across all 7 modified SDK files exited `0` (`0` errors, `0` warnings).
- **CLI (`@876/agent-runtime`):** Targeted Vitest suites (`guidance-sync.test.ts`, `guidance-archive.test.ts`, `cli.test.ts`) passed (`3` files, `26` tests passed). `tsc --noEmit` exited `0`; ESLint across all 4 modified/added CLI files exited `0` (`0` errors, `0` warnings).
- **Instructions check:** `node scripts/check-instructions.mjs` passed (`54 rule files, 6 indexes, 0 local instruction files`).
- **Environment limits:** Local PostgreSQL (`127.0.0.1:55438`) and Docker are unavailable in this environment, so migration SQL was written directly and `prisma migrate deploy` / live DB integration tests were not executed here. Host `tsc` on root, app, `sdk`, and `apps/api` was not run per `00-shared-rules.md` OOM constraints.

No git commits, pushes, merges, or deployments were performed.

---

## 2. Changes

### `apps/api/` (`@876/projects-api`)
- [apps/api/prisma/schema/delivery.prisma](file:///root/projects/876-projects/apps/api/prisma/schema/delivery.prisma) & [apps/api/prisma/migrations/20261115183000_verification_repository_subject/migration.sql](file:///root/projects/876-projects/apps/api/prisma/migrations/20261115183000_verification_repository_subject/migration.sql) (new) — Made `Verification.runId` and `Verification.run` relation nullable; added `subjectType` (default `'run'`), `subjectId`, `metadata` (`Json?`), and index `@@index([tenantId, subjectType, subjectId, kind, createdAt])`.
- [apps/api/src/modules/delivery/delivery.schemas.ts](file:///root/projects/876-projects/apps/api/src/modules/delivery/delivery.schemas.ts), [apps/api/src/modules/delivery/delivery.serializers.ts](file:///root/projects/876-projects/apps/api/src/modules/delivery/delivery.serializers.ts), & [apps/api/src/modules/delivery/delivery.repository.ts](file:///root/projects/876-projects/apps/api/src/modules/delivery/delivery.repository.ts) — Added `'standards-check'` to `CHECK_KINDS`, updated `VerificationRow` / `SerializedVerification` / `serializeVerification` for nullable `runId` plus `subjectType`, `subjectId`, and optional `metadata`, and guarded `updateCheck` when `check.runId` is null.
- [apps/api/src/http/internal-auth.ts](file:///root/projects/876-projects/apps/api/src/http/internal-auth.ts) — Authorized `guidance.draft` (alongside `projects.platform.manage`) on `/guidance/:guidanceId/proposals`, and `guidance.read` (alongside `projects.platform.manage`) on `/repositories/:repositoryId/standards-checks`.
- [apps/api/src/modules/guidance/guidance.repository.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.repository.ts) — Added `findRepositoryMeta`, `resolveRepositoryGuidanceContext` (matching Projects via both `ProjectRepository` and `SoftwareBindingLink` with `ownerType: 'software-entity'`, ordering lead `ProjectTeam` first), and `recordStandardsCheckVerification` (creating `projects_verifications` rows with `runId: null`, `subjectType: 'repository'`, `kind: 'standards-check'`).
- [apps/api/src/modules/guidance/guidance.service.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.service.ts) — Added `forRepository` (filtering published `organization`/`team` `rule`/`skill` non-mirrored artifacts, selecting per-slug scope winners via `selectGuidanceWinner`, checking `projects`/`repositories` applicability, serving canary revisions when distinct from stable for `channel='canary'`, sorting by `targetPath`), `proposeUpstream` (creating a draft revision via `'api'` source with `changeSummary: "Proposed from {repository} by {actor}"` without mutating stable/canary pointers), and `recordStandardsCheck`.
- [apps/api/src/modules/guidance/guidance.controller.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.controller.ts) & [apps/api/src/modules/guidance/guidance.routes.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.routes.ts) — Registered `GET /guidance/for-repository` (before `GET /guidance/:slug`), `POST /guidance/:guidanceId/proposals` (`guidance.draft`), and `POST /repositories/:repositoryId/standards-checks`.
- [apps/api/src/modules/releases/release-intelligence.repository.ts](file:///root/projects/876-projects/apps/api/src/modules/releases/release-intelligence.repository.ts) & [apps/api/src/modules/releases/release-standards.ts](file:///root/projects/876-projects/apps/api/src/modules/releases/release-standards.ts) — Implemented `retrieveLatestStandardsCheck` and replaced the `TODO(guidance)` stub in `latestStandardsCheck(tenantId, repositoryId)` to read the latest `Verification` with `subjectType: 'repository'`, `subjectId: repositoryId`, `kind: 'standards-check'`, returning `{ clean: row.status === 'passed' }`.
- [apps/api/src/modules/guidance/guidance.sync.test.ts](file:///root/projects/876-projects/apps/api/src/modules/guidance/guidance.sync.test.ts) (new) & [apps/api/src/modules/releases/__tests__/releases.service.test.ts](file:///root/projects/876-projects/apps/api/src/modules/releases/__tests__/releases.service.test.ts) — Added HTTP/permission/service tests for `/guidance/for-repository`, `/guidance/:guidanceId/proposals`, and `/repositories/:repositoryId/standards-checks`, plus `latestStandardsCheck` clean/findings release publish gating tests.

### `sdk/` (`@876/projects`)
- [sdk/src/delivery-enums.ts](file:///root/projects/876-projects/sdk/src/delivery-enums.ts), [sdk/src/types.ts](file:///root/projects/876-projects/sdk/src/types.ts), [sdk/src/contracts.ts](file:///root/projects/876-projects/sdk/src/contracts.ts), & [sdk/src/index.ts](file:///root/projects/876-projects/sdk/src/index.ts) — Added `'standards-check'` to `CHECK_KINDS`, `VERIFICATION_SUBJECT_TYPES = ['run', 'repository']`, updated `verificationSchema` (`runId: z.string().nullable()`, `subjectType`, `subjectId`, `metadata`), and exported the new guidance sync/standards-check schemas and types.
- [sdk/src/types/guidance.ts](file:///root/projects/876-projects/sdk/src/types/guidance.ts) & [sdk/src/resources/guidance.ts](file:///root/projects/876-projects/sdk/src/resources/guidance.ts) — Added `guidanceForRepositoryItemSchema`, `guidanceForRepositoryResultSchema`, `guidanceProposeUpstreamInputSchema`, `guidanceProposeUpstreamResultSchema`, `standardsCheckFindingSchema`, `standardsCheckLockSchema`, `standardsCheckInputSchema`, `standardsCheckResultSchema`, and client resource methods `forRepository`, `proposeUpstream`, and `recordStandardsCheck`.
- [sdk/src/resources/guidance.test.ts](file:///root/projects/876-projects/sdk/src/resources/guidance.test.ts) — Added client request/response validation tests for `forRepository`, `proposeUpstream`, and `recordStandardsCheck`.

### `cli/` (`@876/agent-runtime`)
- [cli/src/guidance-sync.ts](file:///root/projects/876-projects/cli/src/guidance-sync.ts) (new) — Implemented `commandGuidanceSync` (`--channel canary`, `--repo`, shared HTML header + sha256 writer, pruning removed `876:shared` files while preserving headerless local files, sorted `.agents/876.lock`, running `pnpm check:instructions` when configured), `commandGuidanceCheck` (`--strict`, `--repo`, detecting `edited`, `behind`, `missing`, `unknown`, and code-fence-aware `broken` relative Markdown links, and posting `standards-checks` Verification), and `commandGuidanceDiff` (`<slug>`, `--all [--json]`, `--propose-upstream`, plus LCS unified diff generator).
- [cli/src/guidance-archive.ts](file:///root/projects/876-projects/cli/src/guidance-archive.ts) & [cli/src/cli.ts](file:///root/projects/876-projects/cli/src/cli.ts) — Dispatched `guidance sync|check|diff` under `commandGuidance` and added help lines matching `cli-text.md` (preserving existing `guidance import-repo` dispatch and help line).
- [cli/src/guidance-sync.test.ts](file:///root/projects/876-projects/cli/src/guidance-sync.test.ts) (new) — Added temp-repo Scenario B end-to-end CLI tests covering initial sync, header & `.agents/876.lock` formatting, `check:instructions` execution, clean check, local edit (`edited`, `diff`, `diff --all --json`, `--propose-upstream`), upstream bump (`behind`), missing file, unknown shared file, broken link vs ignored fenced/external links, unassigned file deletion, local file preservation, and `--channel canary`.

---

## 3. Checks

| Check | Status | Command | Observed Outcome |
| --- | --- | --- | --- |
| Prisma client generate | `observed` | `cd apps/api && node src/scripts/prisma-generate.mjs` | Exited `0`: generated Prisma Client to `./src/db/generated/prisma` in `7.60s`. |
| API guidance & releases unit/route tests | `observed` | `cd apps/api && ../../node_modules/.bin/vitest run --config vitest.config.ts src/modules/guidance/guidance.sync.test.ts src/modules/guidance/guidance.service.test.ts src/modules/guidance/guidance.permissions.test.ts src/modules/guidance/guidance.instruction-archive.test.ts src/modules/guidance/guidance.deliver.test.ts src/modules/guidance/guidance.model-guidance.test.ts src/modules/releases/__tests__/releases.service.test.ts src/modules/releases/__tests__/release-intelligence.test.ts` | Passed: `8` files passed (`8`), `112` tests passed (`112`). |
| SDK guidance & verifications tests | `observed` | `cd sdk && ../node_modules/.bin/vitest run src/guidance src/resources/guidance.test.ts src/resources/delivery-verifications.test.ts` | Passed: `8` files passed (`8`), `92` tests passed (`92`). |
| CLI guidance & CLI dispatch tests | `observed` | `cd cli && ../node_modules/.bin/vitest run src/guidance-archive.test.ts src/guidance-sync.test.ts src/cli.test.ts` | Passed: `3` files passed (`3`), `26` tests passed (`26`). |
| CLI typecheck | `observed` | `cd cli && ../node_modules/.bin/tsc --noEmit` | Exited `0`. |
| Changed-files ESLint (CLI) | `observed` | `cd cli && ../node_modules/.bin/eslint src/guidance-sync.ts src/guidance-sync.test.ts src/guidance-archive.ts src/cli.ts` | Exited `0` (`0` errors, `0` warnings). |
| Changed-files ESLint (SDK) | `observed` | `cd sdk && ../node_modules/.bin/eslint src/delivery-enums.ts src/types.ts src/contracts.ts src/index.ts src/types/guidance.ts src/resources/guidance.ts src/resources/guidance.test.ts` | Exited `0` (`0` errors, `0` warnings). |
| Changed-files ESLint (API) | `observed` | `cd apps/api && ../../node_modules/.bin/eslint --config eslint.config.mjs ...` (all 12 modified/added API files) | Exited `0` (`0` errors; `1` pre-existing warning at `src/modules/guidance/guidance.service.ts:41:10` unused `retrieveSession`). |
| Instruction hygiene check | `observed` | `node scripts/check-instructions.mjs` | Exited `0`: `Instruction hygiene passed: 54 rule files, 6 indexes, 0 local instruction files.` |
| Architecture boundaries check | `observed` | `node scripts/check-api-workspace.mjs` | Exited `0`: `API source, Prisma ownership, package delegation and deployment entrypoint boundaries passed.` |
| DB migration apply & DB integration tests | `could-not-run-here` | — | Local Postgres (`127.0.0.1:55438`) refused connections and `docker` / `pg_isready` were unavailable, so migration SQL could not be applied to a live DB and DB integration suites were not run. |
| Root / App / SDK / API host `tsc` | `not-run` | — | Skipped per `00-shared-rules.md` OOM constraint. |

---

## 4. Deviations

1. **Prisma migration created manually without `migrate dev` shadow DB:** Because no PostgreSQL instance is running in this environment (`ECONNREFUSED 127.0.0.1:55438`), `20261115183000_verification_repository_subject/migration.sql` was authored directly to match `delivery.prisma` and verified via `prisma generate` rather than `prisma migrate dev`.
2. **Release standards-check Prisma query placed in `release-intelligence.repository.ts`:** Per `apps/api` layer boundaries enforced by `check-api-workspace.mjs`, `prisma` is imported in `release-intelligence.repository.ts` (`retrieveLatestStandardsCheck`) and called from `release-standards.ts`.

---

## 5. `TODO(guidance)`

No `TODO(guidance)` strings remain in source or tests. All user-facing CLI text matches `plans/releases-and-shared-rules/guidance/cli-text.md` verbatim. Remaining error and validation strings (e.g., invalid `--channel` flag value, missing `origin` remote, missing local file for `--propose-upstream`) are standard developer/CLI failure lines rather than missing `cli-text.md` copy.

---

## 6. Findings

- **`selectGuidanceWinner` argument shape in `guidance.service.ts`:** `selectGuidanceWinner` expects artifact objects (`GuidanceArtifact & ScopedArtifact`), not `{ artifact, revision }` entry wrappers. Passing entry wrappers initially yielded `null` for all candidates; fixed by passing `group.map((entry) => entry.artifact)` and looking up the matching entry in `guidance.service.ts`.
- **Direct binary execution vs `pnpm --filter`:** Invoking `pnpm --filter` in this workspace interactively prompts (`The modules directories will be removed and reinstalled from scratch. Proceed? (Y/n)`) and stalls background commands, so verification invoked workspace local binaries (`vitest`, `eslint`, `tsc`, `node src/scripts/prisma-generate.mjs`) directly.
- **Unverified against live DB:** When PostgreSQL (`876-projects-issues-test-postgres`) is available, run `prisma migrate deploy` (or `prisma migrate dev` against a throwaway DB) to confirm `20261115183000_verification_repository_subject/migration.sql` applies cleanly and verify DB-backed `guidance.integration.test.ts` / `test:releases-db` suites.
