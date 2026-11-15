# Phase 03b: one tracking policy, one grant scope

**Worker:** Codex Sol high. **Branch:** `feature/releases-and-shared-rules` after 03a is committed. Read
`00-shared-rules.md` first.

## Context

Delivery has two tracking-policy formats and two delegation-grant scopes:

- `ProjectDevelopmentPolicy.policyVersion` (column `policy_version`, default 2, `apps/api/prisma/schema/delivery.prisma:1190`).
  `delivery.policy-snapshot.ts` keeps `LEGACY_V1_TRACKING_POLICY` and `snapshotFromPolicy(policy, version: 1 | 2)`; version-1
  rows and snapshot-less Runs are evaluated with legacy values; `docsEnforcementPolicy` and `reconciliationPolicy` are
  overridden for version 1. `delivery.policy-service.ts` adopts version 2; `delivery.schemas.ts:580` has
  `policyVersion: z.literal(2)`; `delivery.policy-defaults.ts:4`.
- `DelegationToken.scopeVersion` (column `scope_version`, default 1, `delivery.prisma:654`). New tokens get 2
  (`delivery.delegation-service.ts:220,256`). `delivery.worker-authorization.ts` widens access only when `≥ 2`
  (run-assigned Issues, orchestrator role). `mcp/src/principal.ts:59` reads `scopeVersion === 2`.
- MCP `development_policy_adopt_v2` (`mcp/src/tool-definitions.ts:1225`, `handleDevelopmentPolicyAdoptV2` in
  `mcp/src/handlers.ts`, `adoptV2` in `sdk/src/resources/delivery.ts`, the API route and controller behind it,
  `apps/api/src/http/errors.ts:205` "tracking-v2" text).

## Do

1. **Materialise, then drop.** One Prisma migration (`--create-only`, then edit the SQL):
   - For `ProjectDevelopmentPolicy` rows with `policy_version = 1`: set each policy column to the value
     `LEGACY_V1_TRACKING_POLICY` gives it **where the legacy evaluation would have overridden or defaulted it**
     (`docs_enforcement_policy = 'advisory'`, `reconciliation_policy = 'recommended'`, and NULL columns to the legacy
     defaults). Then drop `policy_version`.
   - Stored Run snapshots (find the JSON column that holds the tracking snapshot; name it in the report): for snapshots
     with `"version": 1`, write the legacy values into the missing or overridden keys, then remove the `version` key
     from every snapshot (`jsonb - 'version'`).
   - Runs with **no** snapshot: write a snapshot with the legacy values (that is what they are evaluated with today).
   - `DelegationToken` rows with `scope_version = 1`: set `expires_at` to now (they are short-lived; no compatibility).
     Then drop `scope_version`.
2. Code:
   - `delivery.policy-snapshot.ts`: delete `LEGACY_V1_TRACKING_POLICY`, the `version` parameter and field, every branch on
     version. A missing snapshot field falls back to `DEVELOPMENT_POLICY_DEFAULTS`.
   - Delete the adopt route, controller handler, service function, SDK `adoptV2`, MCP tool and handler, their schemas and
     tests, and the "tracking-v2" error text (rewrite the remaining message without it; if a message has no meaning
     without the version, delete the error code and its uses).
   - `delivery.worker-authorization.ts` and `mcp/src/principal.ts`: the `≥ 2` behaviour is the only behaviour. Remove
     `scopeVersion` from claims, types and token creation.
   - `TrackingPolicySnapshot` type: no `version`.
3. Tests: delete `delivery.policy-version.test.ts`; update the listed tests that construct version 1 or 2 objects;
   add one migration test (on the throwaway database) proving a version-1 policy row keeps its effective values after the
   migration.

## Do not

- Do not change what a version-2 policy or token can do.
- Do not keep a `version: 0` field: the format version is absent (D01).

## Checks

- `pnpm vitest run apps/api/src/modules/delivery mcp/src/handlers.delivery.test.ts mcp/src/principal.test.ts mcp/src/tool-authorization.test.ts`
- Delivery integration tests against the throwaway database.
- MCP typecheck.
- `grep -rnE "policyVersion|scopeVersion|adoptV2|adopt_v2|LEGACY_V1|tracking-v2" apps/api/src sdk/src mcp/src` → only
  OTLP `scopeVersion` in `runtime.otlp*` and `sdk/src/runtime/*`.
