# Report: 06d release intelligence

## 1. Result

**Done, with gaps listed under Deviations.** Readiness, impact and the coordinated Goal, compare, adoption Issues, shipped state, freeze, decision on approval and the shipped report are implemented in `apps/api`, with SDK methods and schemas. Nothing was committed, pushed or deployed. `tsc` for the API, SDK and web app was not run (host limit). The MCP typecheck shows one error that is not mine.

## 2. Changes

API (`apps/api/src/modules/releases/`):
- `release-intelligence.repository.ts` (new): all Prisma queries for 06d.
- `release-readiness.ts` (new): nine checks, labels from guidance, `releases.readinessChecks` blocking, note-approval check.
- `release-impact.ts` (new): consumer walk (cycle-safe), producer-first ordering, coordinated Goal and Issues.
- `release-compare.ts` (new): entries, breaking entries, migrations and bill-of-materials diff; environment names resolve to the deployed version.
- `release-adoption.ts` (new): adoption Issues (open, update, complete) and `releases.issueStateOnProduction` moves.
- `release-shipped.ts` (new): `shippedStateForIssues`, shipped report, CSV and Markdown output.
- `release-freeze.ts` (new): `releases.deployFreeze` evaluation, error params and warning text.
- `releases.service.ts`: release detail has `readiness`. Moving to `released` runs the readiness gate (`projects/release-not-ready`), accepts `decisionId` and `waiverNote`, records the Decision reference, and runs the adoption hook.
- `deployments.service.ts`, `deployments.repository.ts`: production freeze check (warn adds `warning`, block needs `overrideReason` plus `deployments.promote`, audited as `release.deploy_freeze_overridden`). A succeeded production deployment moves linked Issues.
- `release-units.service.ts`, `releases.repository.ts`: `status` has `readiness` for the open Release.
- `releases.schemas.ts`, `releases.activity.ts`, `releases.controller.ts`, `releases.routes.ts`, `index.ts`: new routes `GET release-units/:u/impact`, `POST …/impact/goal`, `GET …/compare?from&to`, `GET /organizations/:o/releases/shipped?from&to&edition&projectIds&format=json|csv|markdown`.
- `apps/api/src/http/routes.ts`, `http/errors.ts`: mount the shipped router; `projects/release-not-ready` and `projects/deploy-freeze` with guidance text.
- `delivery/delivery.repository.ts`, `delivery.decision-insights.ts`, `delivery/index.ts`: `release` is a Decision reference target; the Decision impact lists `releases`.
- `issues/issues.service.ts`, `issues.serializers.ts`: single-Issue reads carry `shipped`.
- `docs/docs.why.ts`, `docs.changes.ts` and their repositories: `shipped` per Run/Issue.

SDK and MCP:
- `sdk/src/preferences/catalog.ts` (+ test): `releases.readinessChecks`, `releases.adoptionIssues`, `releases.issueStateOnProduction`, `releases.deployFreeze`.
- `sdk/src/types.ts`, `types/shipped.ts`, `types/docs-progressive.ts`, `contracts.ts`, `resources/releases.ts`: schemas and the `impact`, `createImpactGoal`, `compare` and `shipped` methods; `readiness` on release detail and unit status; `decisionId`, `waiverNote`, `overrideReason`; `shipped` on Issues and docs responses; `release` Decision target and `releases` on impact.
- `mcp/src/format.ts`: Issue "Release:" line (labels from ui-copy) and releases in Decision impact. `src/features/decisions/decision-record-view.tsx`: `release` label.

Tests:
- New: `release-intelligence.test.ts` (pure logic) and `release-intelligence.integration.test.ts` (8 DB tests, one per section plus readiness).
- Updated mocks: `releases.controller/routes/service.test.ts`, `docs.why/changes.test.ts`, `issues.test.ts`, `issue-links.test.ts`.

## 3. Checks

- `npx vitest run --config vitest.releases-db.config.ts` (throwaway DB `projects_releases_test`, all 227 migrations applied, dropped afterwards) → 4 files, 20 tests passed → observed. Includes readiness blocking by preference, transitive impact with a cycle across two Projects and the Goal, compare, adoption created once, updated and completed, shipped states, freeze warn/block/override, Decision reference and waiver, shipped window boundaries.
- `npx vitest run src/modules/releases src/http` → passed after mock updates (the DB files skipped there) → observed.
- `npx vitest run src/modules/docs src/modules/issues src/modules/delivery` → 7 failures in `issues.test.ts` before the mock fix; `issues.test.ts` rerun: 100 passed → observed. Not rerun as a whole after the fix.
- `cd sdk && npx vitest run src/preferences src/resources/releases.test.ts` → 39 passed → observed.
- MCP `tsc --noEmit` → one error, `handlers.delivery.test.ts` `docsTier1Gate` (another agent's in-flight edit) → observed.
- `tsc` for `apps/api`, `sdk`, web → not-run (out of memory on this host). New code is not type-checked.

## 4. Deviations

- **External key.** Issues have no external-key field. Adoption keys `adopt:{consumer}:{producer}` are stored on a `WorkItemDevelopmentLink` of kind `adoption` (`metadata.targetVersion` holds the target version).
- **Coordinated Goal.** The producer also gets a step (Step 1), so `m` is consumers + 1. `issues.create` rejects a Goal from another Project, so only the producer-Project Issues join the Goal; consumer Issues in other Projects carry "Step n of m" but no `goalId`. The Goal is created without a follower (see Findings).
- **Verification on the candidate commit.** Verification has no commit column. I match `toolchain.commitSha` equal to the Release's commit, plus Verifications cited by the Release's Deployments.
- **Docs gaps.** Changed paths per commit are not stored, so `docs` runs `computeDocsGaps` for the unit's software entity (children included) and counts non-ok gaps.
- **Findings per Issue.** Open findings are those with `linkedIssueId` in the linked Issues, or from Executions assigned to them.
- **Notes check.** Reads `releases.notes.approval` (Phase 10, not yet in the catalog; treated as none until then) and `notes.<view>.state` or `notes.<view>.<locale>.state`.
- **Readiness `detail`** is short factual data ("2 entries", "1 failed of 3", "Not checked"), not guidance prose. `standards` is an advisory "Not checked" until Phase 15.
- **Shipped window** is `from <= first production start < to` using `startedAt`; "highlight" is `notes.public.headline` when `notes.public.state` is `approved`.
- **Unit `status`** reports readiness of the unit's newest draft or candidate Release (null when none).

## 5. TODO(guidance)

- `sdk/src/preferences/catalog.ts`: label and description for the four new preferences.
- `release-freeze.ts`: wording of `{reason}` when a freeze has no reason (now "no reason recorded"), and the `{scope}` text for an organization freeze ("this organization").
- Adoption and coordinated Issue titles/descriptions beyond "Adopt {package} {version}", "Coordinated change: {unit}" and "Step {n} of {m}": the Issue title for each coordinated step is "Coordinated change: {unit} — {step unit}", which is not in guidance.
- MCP: no tool text for `release_impact`, `release_compare` or readiness was added (06c owns the tools).

## 6. Findings

- `projects_followers_subject_chk` allows only `project`, `milestone`, `work-item`, but `goal-details.service.createGoal` follows subject type `goal` when `actorUserId` is set. Creating a Goal with an acting user fails against the migrated schema. I avoided it by passing no actor.
- `issues.create` cannot place an Issue in a Goal of another Project, which limits cross-Project coordinated Goals.
- `visibleProjectIds` still returns every id, so impact and shipped are not yet restricted per Project.
- Phase 10 note state shape is not defined in code; the notes check is tolerant of both shapes.
- `handlers.delivery.test.ts` (MCP) references `docsTier1Gate`, which no longer exists on the policy type.
