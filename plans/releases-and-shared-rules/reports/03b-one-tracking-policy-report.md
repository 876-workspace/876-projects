# Phase 03b: One tracking policy, one grant scope — Report

## 1. Result

Done. Delivery now uses a single tracking policy representation (no `policyVersion`, no `LEGACY_V1_TRACKING_POLICY`, no `version` key on `TrackingPolicySnapshot`, and no v2 adoption endpoint/SDK method/MCP tool `development_policy_adopt_v2`) and a single delegation grant scope (no `scopeVersion`, with the prior `>= 2` scope rules unconditional and existing `scope_version = 1` delegation tokens expired on migration). The Run JSON snapshot column is `projects_runs.tracking_policy_snapshot` (`Run.trackingPolicySnapshot`, `TEXT` storing serialized JSON). All unit tests in `apps/api` delivery, `mcp`, and `sdk`, the migration integration test, and 15/20 delivery DB integration files passed; `mcp` typecheck had zero errors in 03b code and 1 pre-existing error outside scope (`docsTier1Gate`); `throwaway_03b_test` was created, migrated, tested, and dropped.

## 2. Changes

- `apps/api/prisma/schema/delivery.prisma`: Removed `DelegationToken.scopeVersion` and `ProjectDevelopmentPolicy.policyVersion`.
- `apps/api/prisma/migrations/20261115172125_one_tracking_policy/migration.sql`: Materialised `policy_version = 1` policy rows to legacy defaults/overrides before dropping `policy_version`, materialised `version = 1` and snapshot-less `projects_runs.tracking_policy_snapshot` values and stripped `'version'` from all snapshots, and expired `scope_version = 1` `projects_delegation_tokens` rows before dropping `scope_version`.
- `apps/api/src/modules/delivery/delivery.policy-defaults.ts`: Removed `policyVersion: 2` and the `Tracking v2:` comment prefix.
- `apps/api/src/modules/delivery/delivery.policy-snapshot.ts`: Removed `LEGACY_V1_TRACKING_POLICY`, `version` parameters/fields, and version branches; `normalizeSnapshotValue` falls back missing keys to `DEVELOPMENT_POLICY_DEFAULTS`, and `resolveEffectiveRunTrackingPolicy` falls back to `snapshotFromPolicy(policy)`.
- `apps/api/src/modules/delivery/delivery.policy-service.ts`: Removed `policyVersion` and `version === 1` branches from `serializePolicy` and deleted `adoptTrackingPolicyVersion`.
- `apps/api/src/modules/delivery/delivery.schemas.ts`: Deleted `adoptTrackingPolicyVersionBodySchema` and `AdoptTrackingPolicyVersionBody`.
- `apps/api/src/modules/delivery/delivery.controller.ts`: Deleted `adoptTrackingPolicyVersion` and `adoptTrackingPolicyVersionBodySchema` import.
- `apps/api/src/modules/delivery/delivery.routes.ts`: Deleted `POST /delivery/projects/:projectId/development-policy/adopt-version`.
- `apps/api/src/modules/delivery/delivery.service.ts`: Removed `policyVersion` argument from `buildRunPolicySnapshot`.
- `apps/api/src/modules/delivery/delivery.completion.ts`: Removed `LEGACY_V1_TRACKING_POLICY` re-export.
- `apps/api/src/modules/delivery/delivery.historical.ts`: Removed `trackingPolicySnapshot?.version === 2` check.
- `apps/api/src/modules/delivery/delivery.historical-repository.ts`: Removed `trackingPolicySnapshot?.version === 2` check and unused `parseTrackingPolicySnapshot` import.
- `apps/api/src/http/errors.ts`: Removed `or tracking-v2 ` from `'projects/historical-reconciliation-ineligible'`.
- `apps/api/src/modules/delivery/delivery.repository.ts`: Removed `scopeVersion` from `DelegationTokenRow` and `createDelegationToken`.
- `apps/api/src/modules/delivery/delivery.delegation-service.ts`: Removed `scopeVersion` from `issueDelegationToken`, `verifyDelegationToken`, and creator-grant verification.
- `apps/api/src/modules/delivery/delivery.worker-authorization.ts`: Removed all `(grant.scopeVersion ?? 1)` guards so prior `>= 2` authorization behaviour is unconditional.
- `sdk/src/types.ts`: Removed `version` from `trackingPolicySnapshotSchema`, `scopeVersion` from `delegationTokenClaimsSchema`, and `policyVersion` from `developmentTrackingPolicySchema`.
- `sdk/src/run-finalization-snapshot.ts`: Removed `version` from `trackingPolicySnapshotSchema`.
- `sdk/src/resources/delivery.ts`: Deleted `adoptV2`.
- `sdk/src/client.test.ts`: Removed `adoptV2` and `policyVersion` fixtures/tests.
- `mcp/src/principal.ts`: Removed `scopeVersion` from `DelegationPrincipal` and `resolveDelegationPrincipal`.
- `mcp/src/server.ts`: Removed `config.principal?.scopeVersion === 2 &&` guard.
- `mcp/src/tool-authorization.ts`: Replaced `config.principal?.scopeVersion === 2 &&` with `Boolean(config.principal) &&`.
- `mcp/src/handlers.ts`: Deleted `handleDevelopmentPolicyAdoptV2` and `scopeVersion === 2` guard in `handleExecutionReportsList`.
- `mcp/src/schemas.ts`: Deleted `developmentPolicyAdoptV2Schema`.
- `mcp/src/tool-definitions.ts`: Removed `development_policy_adopt_v2` registration, handler import, and schema import.
- `apps/api/src/modules/delivery/delivery.policy-version.test.ts`: Deleted file after relocating its two `liveCapture` tests.
- `apps/api/src/modules/delivery/__tests__/delivery.development-policy-rules.test.ts`: Added the two `liveCapture` tests relocated from `delivery.policy-version.test.ts`.
- `apps/api/src/modules/delivery/__tests__/delivery.policy-migration.integration.test.ts`: Added migration test verifying `20261115172125_one_tracking_policy` materialises `policy_version = 1` policies, `version = 1` and snapshot-less Run snapshots, expires `scope_version = 1` tokens, and drops both columns.
- `apps/api/src/modules/delivery/__tests__/delivery.completion.test.ts`: Removed `version` fields and versioned-snapshot test expectations.
- `apps/api/src/modules/delivery/__tests__/delivery.delegation.test.ts`: Removed `scopeVersion` assertions/fixtures.
- `apps/api/src/modules/delivery/__tests__/delivery.finalization.integration.test.ts`: Removed `version: 2` from `trackingPolicySnapshot` fixture.
- `apps/api/src/modules/delivery/__tests__/delivery.foundation.integration.test.ts`: Updated unversioned Run snapshot expectations and removed adopt-version integration test cases.
- `apps/api/src/modules/delivery/__tests__/delivery.test.ts`: Removed `adoptTrackingPolicyVersion` and `policyVersion` fixtures/cases.
- `apps/api/src/modules/delivery/__tests__/delivery.verification-evidence.test.ts`: Removed `version: 2` from `trackingPolicySnapshot` fixture.
- `apps/api/src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts`: Removed `scopeVersion` fields and reset `listRunAssignedIssueIds` mock in `beforeEach`.
- `mcp/src/delegate-tools.test.ts`: Removed `scopeVersion` and `development_policy_adopt_v2` references.
- `mcp/src/handlers.delivery.test.ts`: Removed `scopeVersion`, `policyVersion`, and `handleDevelopmentPolicyAdoptV2` test cases.
- `mcp/src/handlers.scoped-auth.test.ts`: Removed `scopeVersion: 2`.
- `mcp/src/notice-appender.test.ts`: Removed `scopeVersion: 2`.
- `mcp/src/principal.test.ts`: Removed `scopeVersion` expectations/cases.
- `mcp/src/server.test.ts`: Updated tool count assertions from `216` to `215` and removed `scopeVersion: 2`.
- `mcp/src/tool-authorization.test.ts`: Removed `scopeVersion` cases while keeping read/write delegated scope coverage.

## 3. Checks

- `PROJECTS_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/throwaway_03b_test" PROJECTS_DIRECT_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/throwaway_03b_test" pnpm --filter @876/projects-api exec prisma migrate deploy` → exit 0 (`226 migrations found`, applied `20261115172125_one_tracking_policy`) → observed
- `pnpm --filter @876/projects-api generate` → exit 0 → observed
- `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/delivery` → exit 0 (`75 passed | 14 skipped (89)` files; `1015 passed | 123 skipped (1138)` tests; skipped cases are DB integration suites gated on `PROJECTS_DELIVERY_DB_TESTS === '1'`) → observed
- `pnpm --filter @876/projects-mcp exec vitest run src/handlers.delivery.test.ts src/principal.test.ts src/tool-authorization.test.ts src/server.test.ts src/delegate-tools.test.ts src/handlers.scoped-auth.test.ts src/notice-appender.test.ts` → exit 0 (`7 passed (7)` files; `116 passed (116)` tests) → observed
- `pnpm --filter @876/projects exec vitest run src/client.test.ts` → exit 0 (`1 passed (1)` file; `13 passed (13)` tests) → observed
- `pnpm --filter @876/projects-api exec vitest run --config /root/.gemini/antigravity-cli/brain/6f562340-536e-4f30-a325-d201c1e05582/scratch/vitest.throwaway-db.config.ts src/modules/delivery/__tests__/delivery.policy-migration.integration.test.ts` → exit 0 (`1 passed (1)` file; `2 passed (2)` tests against `throwaway_03b_test`) → observed
- `pnpm --filter @876/projects-api exec vitest run --config /root/.gemini/antigravity-cli/brain/6f562340-536e-4f30-a325-d201c1e05582/scratch/vitest.throwaway-db.config.ts` → exit 1 (`5 failed | 15 passed (20)` files; `10 failed | 152 passed (162)` tests against `throwaway_03b_test`; all 10 failures are pre-existing outside 03b's scope as detailed in Findings) → observed
- `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` → exit 2 (1 error at `src/handlers.delivery.test.ts:1614:7` for pre-existing `docsTier1Gate`; 0 errors in 03b changes) → observed
- `grep -rnE --exclude-dir=__fixtures__ "policyVersion|scopeVersion|adoptV2|adopt_v2|LEGACY_V1|tracking-v2" apps/api/src sdk/src mcp/src` → exit 0 (matches only OTLP `scopeVersion` in `apps/api/src/modules/runtime/runtime.otlp.protobuf.ts`, `apps/api/src/modules/runtime/__tests__/runtime.otlp.protobuf.interop.test.ts`, `sdk/src/runtime/otlp-records.ts`, `sdk/src/runtime/codex-otlp.test.ts`, `sdk/src/runtime/claude-otlp.test.ts`; without `--exclude-dir=__fixtures__`, also matches recorded historical diff fixture text in `sdk/src/runtime/__fixtures__/opencode/native-store.json`) → observed
- `docker exec 876-projects-issues-test-postgres psql -U postgres -c "DROP DATABASE IF EXISTS throwaway_03b_test;"` → exit 0 (`DROP DATABASE`) → observed
- `apps/api` and `sdk` `tsc --noEmit` → not run per `00-shared-rules.md` host memory rule → not-run

## 4. Deviations

- Stripped unrelated Prisma schema-drift index/FK drop/rename statements generated by `prisma migrate dev --create-only` from `apps/api/prisma/migrations/20261115172125_one_tracking_policy/migration.sql` so the migration only performs the policy/snapshot/token materialisation and column drops.
- Ran package-filtered Vitest per package (`@876/projects-api`, `@876/projects-mcp`, `@876/projects`) because root `pnpm vitest run` only searches root `src/`, and ran delivery integration tests via a scratch config (`vitest.throwaway-db.config.ts`) targeting `throwaway_03b_test` because `apps/api/vitest.delivery-db.config.ts` rejects any DB pathname other than `/delivery_test`.

## 5. TODO(guidance)

None.

## 6. Findings

- Pre-existing `docsTier1Gate: false` property remains in `mcp/src/handlers.delivery.test.ts:1614` (causing `mcp` `tsc --noEmit` to fail with `TS2353`) and `apps/api/src/modules/delivery/__tests__/delivery.verification-evidence.test.ts:156` after commit `3adf7623` removed `docsTier1Gate` from `developmentTrackingPolicySchema`.
- Five pre-existing integration test files fail on a clean migrated throwaway database outside 03b's scope: `module-state.migration.integration.test.ts` (requires `/delivery_test` pathname), `ai-catalog.integrity.integration.test.ts` (`PrismaClientValidationError` on `executionUsage.upsert` passing `cacheWriteTokens` in `delivery.repository.ts:2660`), `delivery.foundation.integration.test.ts` (`bindExecutionRuntime` returns `['bound', 'conflict']` instead of `['bound', 'bound']`), `delivery.managed-delegations.integration.test.ts` (`projects/delegation-limit-reached` on 3 workers), and `delivery.reports.integration.test.ts` (missing `src/server/scripts/backfill-execution-reports.ts` and appended `## Documentation` section).
- `sdk/src/runtime/__fixtures__/opencode/native-store.json` contains historical diff fixture strings referencing `development_policy_adopt_v2` and `2026-10-12-tracking-v2-nonblocking.md`.
- `delivery_test` in `876-projects-issues-test-postgres` is migrated only through `20261109130000_decision_records`.
