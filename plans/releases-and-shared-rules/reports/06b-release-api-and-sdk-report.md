# Report: 06b release API and SDK

## 1. Result

**Partial.** The release routes, services, SDK resources and tests for everything in the brief's route table and the
rollback addition are done and pass. The 06d routes (`impact`, `impact/goal`, `compare`, `releases/shipped`) and their SDK
methods are **not** added: their services belong to Phase 06d and do not exist yet, so a route would have nothing to
call. Nothing was committed, pushed or deployed.

## 2. Changes

- `apps/api/src/modules/releases/releases.routes.ts`: new route layout (units own `status`, `releases/prepare`, `change-entries`, `rollback`; releases own `deployments`; `PATCH /deployments/:id`; org `GET /deployments/current`). Removed `POST /releases`, `POST /releases/prepare`, `release-changes`, `/pending`, `/consumers`, `/current-version`.
- `.../releases.controller.ts`: handlers for the new routes; unit comes from the path; `deployments.promote` and `releases.publish` checks stay in the controller.
- `.../releases.schemas.ts`: bodies no longer carry `unit` or `releaseId`; added `updateDeploymentBodySchema`, `rollbackBodySchema`, `listChangeEntriesQuerySchema`, `currentDeploymentsQuerySchema` and param schemas.
- `.../releases.service.ts`: `retrieve` returns the release with `changeEntries` and `deployments`.
- `.../release-units.service.ts`: `status` (pending, proposed version, consumers, current per environment).
- `.../change-entries.service.ts`, `change-entries.repository.ts`: `list` with the `unreleased` filter.
- `.../deployments.service.ts`, `deployments.repository.ts`: `update` (production needs promote), `rollback`, `currentForOrganization`.
- `apps/api/src/http/routes.ts`: mounts the organization deployments router; drops `release-changes`.
- `apps/api/src/http/errors.ts`: `projects/rollback-target-missing` (guidance text), `projects/deployment-not-found`.
- `sdk/src/types.ts`, `sdk/src/contracts.ts`: new Release shape (version, channel, four statuses, artifact, bill of materials) and schemas for units, change entries, deployments, status, rollback and current deployments.
- `sdk/src/resources/releases.ts`, `sdk/src/client.ts`: `releases` (`prepare`, `remove(…, expectedRevision)`), new `releaseUnits`, `changeEntries`, `deployments` resources.
- `sdk/README.md`: short Releases section.
- Tests: `releases/__tests__/releases.routes.test.ts`, `releases.controller.test.ts`, `release-api.integration.test.ts`; `sdk/src/resources/releases.test.ts`, `sdk/src/client.test.ts` (resource names).

## 3. Checks

- `cd apps/api && npx vitest run src/modules/releases src/http` → 10 files passed, 3 skipped (DB), 109 tests passed → observed.
- `cd apps/api && npx vitest run --config vitest.releases-db.config.ts` (throwaway database `projects_releases_test` on the test container, all migrations applied by hand, dropped afterwards) → 3 files, 12 tests passed → observed. Covers status, change entry list, release detail, deployment update and forbidden/not-found, rollback (missing target, previous version, withdraw), org current deployments.
- `cd apps/api && npx vitest run src/modules` (full modules, rerun) → failures only in `module-boundaries.test.ts` (3) and `preferences.service.test.ts` (2), both reported in 06a as pre-existing → observed. An earlier run during another agent's in-flight delivery edits showed 80 failures in 8 files; they were gone on rerun.
- `cd sdk && npx vitest run src/resources src/client.test.ts src/product.test.ts` → 72 files passed, 1 failed (435 passed, 1 failed) → observed. The failure is `client.test.ts` "adopts tracking policy v2…": `client.delivery.policy.adoptV2` no longer exists. Not mine; see Findings.
- `tsc` for `apps/api`, `sdk` and the web app → not-run (out of memory on this host, per the shared rules). The new code is therefore untyped-checked; vitest does not type-check.
- MCP typecheck → not-run (no MCP file changed by me).

## 4. Deviations

- **Response field names are camelCase, not snake_case.** The brief says snake_case "like the rest of the module", but the module's serializers (and the SDK) are camelCase; only the list query uses `starting_after`. I kept camelCase.
- **Permissions for units and change entries** use `projects.edit` (brief: "edit"), not `releases.manage` as 06a had. `prepare` and `PATCH /releases/:id` use `releases.manage`.
- **06d routes and SDK methods not added** (see Result).
- `POST /releases` (create with an explicit version) is removed as a route; `releases.service.create` stays because tests use it.
- **Rollback** picks the newest earlier succeeded deployment of the same environment and edition whose release is `released`; `toVersion` must be a different `released` Release of the unit. The new `started` Deployment copies the current edition and provider. The current Deployment is marked `rolled-back` immediately; `reason` is stored in the activity event.
- **`GET /organizations/:o/deployments/current`** scans the latest 2000 succeeded deployments and keeps the newest per unit, environment and edition; project visibility goes through `visibleProjectIds` (today it returns every Project).
- `release-units/:id/status` returns the full consumers list and one latest succeeded deployment per environment (preview, staging, production), any edition.

## 5. TODO(guidance)

- `apps/api/src/http/errors.ts`: wording for `projects/deployment-not-found` (no guidance text exists).
- Carried over from 06a: wording for `release-revision-conflict`, `release-transition-invalid`, `release-publish-incomplete`, `release-unit-taken`.

## 6. Findings (not fixed)

- Other uncommitted edits appeared in this checkout while I worked (delivery module, `mcp/src/handlers.ts`, `mcp/src/principal.ts`, `sdk/src/resources/delivery.ts`, tracking-policy "v2" removal). They are not mine. The one SDK test failure comes from that work (`client.test.ts` still calls `adoptV2`).
- The web app (`src/lib/clients/projects.ts`, `src/features/projects/releases/*`, `src/app/api/projects/[projectId]/releases/*`) and `mcp/src/docs-collectors.test.ts` still use the old Release shape (`planned | released | archived`, `CreateReleaseInput`, DELETE without a body). They will not compile against the new SDK types until 06c/06e update them.
- `latestSucceeded` orders by `startedAt` in whole seconds, then by random id, so two succeeded deployments of one unit in the same second pick an arbitrary "current". My DB test sets distinct start times to avoid it.
- `visibleProjectIds` returns every id, so the organization "What's deployed" read is not yet restricted per Project.
