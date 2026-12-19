# Organization and project documentation settings

Issue: PROJ-962 · Plan: Developer documentation publications and source discovery, Phase 3 · Worker: Claude Duet (Opus 5.5)
Decisions: D04, D08

## Objective

Documentation requirements become settings: organization defaults and floors, project overrides that may only tighten, one server-side resolver used by `docs.check`, Run completion, the API and the SDK.

## Where you work

Repository `raheemja/876-projects`. Create branch `feat/docs-settings` from `origin/feat/docs-publications-model` (the previous phase's branch, so you build on its code). Commit, push and open one pull request from `feat/docs-settings` into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Edit `apps/api/prisma/schema/docs.prisma`, a migration, `apps/api/src/modules/docs/docs.project-config*.ts`, `apps/api/src/modules/delivery/delivery.completion.ts`, `apps/api/src/modules/docs/docs.reconcile.ts`, `apps/api/src/modules/preferences/` only if a preference key moves, `sdk/src/types/`, the settings pages under `src/app/(app)/settings/` and `src/app/(app)/projects/[projectId]/settings/`, and tests.

## Current code

- `DocsProjectConfig`: `archetypes`, `categoryGroups`, `profile` (JSON, the container classification `DocsProjectProfile`), `repoWrites`.
- Preferences `docs.approval` and `docs.depth` are read in `docs.units.repository.ts` `writeBatch` through `resolveForProject`.
- `resolveEffectiveDocsGate(state)` in `delivery.completion.ts` (line 201) reads `docs.gate` from the Run tracking snapshot, the Run, preferences, docs debt or policy, and returns `off` when none is set. `resolveRunDocsGate` and `extractSnapshotDocsGate` in `docs.reconcile.ts` do the same for docs evaluation.
- Organization settings have only Docs teamspaces (`src/app/(app)/settings/docs-teamspaces`).

## Target shape

1. Model `DocsPolicy` with `tenantId`, nullable `projectId` (null is the organization default), `enforcement` (`disabled`, `advisory`, `required`, `strict`), `scope` (`contracts`, `all`), `profile` (`stripe`, `general`), `discovery` JSON (`adapters` on or off, `sourceRoots`, `excludedPaths`, SDK classification overrides), `agentRights` JSON (`draft`, `publish`), `defaultVisibility`, `floor` JSON on the organization row (minimum enforcement and scope, whether `disabled` is allowed). Unique `(tenantId, projectId)`.
2. `resolveDocsPolicy(tenantId, projectId)` returns the effective policy with a `source` per field (`organization`, `project`, `built-in`). Built-in default for a new organization: `required`, `contracts`, `stripe`. A project value below the floor is rejected on write with `projects/invalid-request` naming the floor.
3. Replace `resolveEffectiveDocsGate` and `resolveRunDocsGate` with the resolver. Map: `disabled` or `advisory` → gate `off` for blocking but gaps still computed; `required` and `strict` → gate from `scope`. A Run's tracking snapshot may still pin a stricter value; never a weaker one.
4. Move `docs.approval` and `docs.depth` preferences into the policy (`publishing.requireReview`, `depth`) and delete the preference keys. Pre-launch: no fallback.
5. API: `GET/PUT /organizations/:id/docs/policy`, `GET/PUT /projects/:projectId/docs/policy`, `GET /projects/:projectId/docs/policy/effective`. SDK and MCP read. `docs.check` returns `policy` in its result.
6. Settings pages: Organization, Settings, Documentation; Project, Settings, Documentation. Inherited values show their source and can be overridden only upward.

## Tests

Resolver table tests (organization only, project tightening, project weakening refused, `disabled` allowed or refused by floor). Completion tests that an unset policy resolves to the organization default, not `off`. Route authorization: settings writes need `documentation.manage` for agents and project admin for people. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery. A test that needs a database you do not have is reported as not run, with the reason.

## Out of scope

Discovery adapters themselves (Phase 5), Issue completion holds (Phase 12).

## Report

Write `plans/documentation-publications/reports/03-documentation-settings.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report on your branch with the code, in its own `docs(plans):` commit.
