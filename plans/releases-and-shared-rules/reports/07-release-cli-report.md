# Phase 07 Report — Release & Deploy CLI

## Result

Implemented the `eight76 release` (`status`, `prepare`, `publish`, `hotfix`, `impact`, `verify`) and `eight76 deploy` (`<unit>`, `record`, `rollback`) CLI commands, changeset parsing/isolation, `@876/*` bill-of-materials collection, local-dependency guards, and CLI routing/help text in `cli/` against the `@876/projects` SDK without committing, pushing, or deploying.

## Changes

- [cli/src/changesets.ts](../../../cli/src/changesets.ts): Parses `.changeset/*.md` (ignoring `README.md`, enforcing v0 `patch|minor` bumps), groups by package, isolates unchosen and splits multi-package changesets during `release prepare`, and restores them on both success and failure.
- [cli/src/changesets.test.ts](../../../cli/src/changesets.test.ts): Unit tests for changeset parsing, v0 validation, multi-package isolation, and failure restore.
- [cli/src/bill-of-materials.ts](../../../cli/src/bill-of-materials.ts): Collects `@876/*` workspace and registry dependencies via `pnpm list --json` and `pnpm-lock.yaml` `importers:`, and implements `checkLocalDependencies` (`LocalDependencyError`, code `projects/release-local-dependency`).
- [cli/src/bill-of-materials.test.ts](../../../cli/src/bill-of-materials.test.ts): Unit tests for lockfile importer parsing, BOM resolution, and intra-repo vs outside-repo `file:`/`link:` guards.
- [cli/src/release.ts](../../../cli/src/release.ts): Implements `commandRelease` covering:
  - `status` (`--compare <a> <b>`, local uncommitted/unsynced changesets, consumer behind counts, `git cherry` hotfix ahead counts, always exit `0`).
  - `prepare` (clean tree & `main`/`release/*` guards, local dependency guard, idempotent changeset sync to `changeEntries` with commit SHA and PR URL, changeset isolation + `pnpm changeset version` + restore, `--version` v0 override, `--pre alpha|beta`, `--goal`, `--commit`, `--at <sha>` detached worktree cut, second-run draft→candidate promotion, magic-word commit Issue linking, migration glob detection).
  - `publish` (local dependency guard, BOM capture, `pnpm pack` tarball or `git archive` sha256 commit artifact preserving migrations, `.agents/876.lock` snapshot, idempotent annotated tag + push, `--npm` publish gate, `CHANGELOG.md` approved section, `releases.update` to `released`).
  - `hotfix <unit> --from <tag>`, `impact <unit> [--create-goal]`, and `verify <unit> <version>`.
- [cli/src/release.test.ts](../../../cli/src/release.test.ts): Integration tests with temporary bare-remote git repositories covering `status`, `prepare`, `publish` (including Scenario G idempotent retry), `hotfix`, `impact`, and `verify`.
- [cli/src/deploy.ts](../../../cli/src/deploy.ts): Implements `commandDeploy` covering:
  - `<unit> --env staging|production [--prod] [--version] [--override-reason] [--edition] [--run]`: production `--prod` + `released` enforcement, production migration reminders, `deployments.record` (`started` with `replacesDeploymentId` and freeze warning/block handling), detached `git worktree` checkout, Netlify command execution (`CI=1`, stdin ignored, `--prod` only on production, `--json` parsing) and Vercel branch push + polling (never logging `VERCEL_TOKEN`), failed deployment recording (Scenario H), HTTP smoke check with optional `verifications.create` (`kind: 'runtime'`) & `deployments.update` linkage, and rollback guidance on smoke failure.
  - `record` and `rollback <unit> --env <env> [--to <version>] --reason <text> [--withdraw]`.
- [cli/src/deploy.test.ts](../../../cli/src/deploy.test.ts): Integration tests with temp git repos and mocked provider/SDK transport for staging/prod Netlify deploys, Scenario H failure recording, freezes & `--override-reason`, Vercel polling & secret redaction, `deploy record`, smoke checks, and `deploy rollback`.
- [cli/src/cli.ts](../../../cli/src/cli.ts): Added `release` and `deploy` usage lines from `guidance/cli-text.md` and wired `commandRelease` / `commandDeploy` in `runCli`.
- [cli/src/cli.test.ts](../../../cli/src/cli.test.ts): Added routing and help text assertions for `release` and `deploy`.

## Checks

All checks ran in `cli/` after the final edits:

- `cd cli && ../node_modules/.bin/tsc --noEmit` — passed (exit 0, 0 errors).
- `cd cli && ../node_modules/.bin/vitest run src/changesets.test.ts src/bill-of-materials.test.ts src/release.test.ts src/deploy.test.ts src/cli.test.ts` — passed (5 test files, 38 passed).
- `pnpm --filter @876/agent-runtime test` — passed (101 test files, 1140 passed, 1 pre-existing skipped test unrelated to Phase 07).
- `pnpm --filter @876/agent-runtime build` — ESM bundles built; tsup DTS worker exited with `ERR_WORKER_OUT_OF_MEMORY` on this host (`Exit status 1`).
- `AGENT_TOOLS_DTS=0 pnpm --filter @876/agent-runtime build` — passed (exit 0, ESM bundles built).

## Deviations

1. **`release prepare` `--version` and `--goal`**: `POST .../release-units/:unitId/releases/prepare` accepts only `{ pre?: 'alpha' | 'beta' }`, and the `Release` schema has no `goalId` field. `release prepare` applies `--version` via a follow-up `releases.update` call and validates `--goal` via `goals.list` without attaching `goalId` to the Release record.
2. **Idempotent changeset sync**: `POST .../change-entries` does not deduplicate `source` server-side, so `release.ts` checks `changeEntries.list` and skips already-synced `source` keys (`<file>:<tagPrefix>`, `<file>:<packageName>`, `<file>:<unitId>`).
3. **Commit magic-word Issue linking**: No dedicated HTTP endpoint exists for `apps/api/src/modules/development-links/magic-words.ts`, so `release.ts` implements matching commit-keyword extraction (`extractCommitIssueIdentifiers`) and links each referenced Issue via `issues.update(orgId, identifier, { releaseId })`.
4. **Deployment replacement & freeze warnings**: `deployments.update` (`PATCH`) does not accept `replacesDeploymentId`, so `deploy.ts` passes `replacesDeploymentId` on initial `deployments.record` (`POST`). Freeze warning strings are read via runtime property narrowing because the SDK `Deployment` schema does not declare `warning`.
5. **Smoke-check verification kind & `runId`**: `CreateVerificationInput['kind']` does not include `'smoke'`, so smoke checks record `kind: 'runtime'` with `status: 'passed' | 'failed'`, `command`, `durationMs`, and `externalUrl` when a `runId` is supplied via `--run`, `PROJECTS_RUN_ID`, or `PROJECTS_EXECUTION_ID` lookup (omitting verification creation when no Run context is present).
6. **Changelog notes format**: Server readiness expects `notes.changelog` as `{ state: 'approved', markdown }`; `release publish` writes that shape when a matching version section is found in `CHANGELOG.md`.

## TODO(guidance)

None — all CLI command help and output strings were sourced from `plans/releases-and-shared-rules/guidance/cli-text.md` and `plans/releases-and-shared-rules/guidance/mcp-tools.md`.

## Findings

- `globToRegex` in `cli/src/release.ts` initially replaced `**` with `.*` before replacing `*` with `[^/]*`, which corrupted `**/prisma/migrations/**` into `.[^/]*` and missed nested migration SQL files (`001_init/migration.sql`). Switching to placeholder tokens before `*` expansion fixed nested migration detection, verified in `cli/src/release.test.ts`.
- `releases.list` in `@876/projects` returns `{ object: 'list', data: Release[] }` whereas `releaseUnits.list` returns `{ items: ReleaseUnit[] }` and `changeEntries.list` takes `(orgId, projectId, unitId, query)` and returns `ChangeEntry[]`. Aligning all call sites and mock shapes against `tsc --noEmit` eliminated response-shape mismatches.
