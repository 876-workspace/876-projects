---
brief: 05-gate-preference
status: completed
result: Replaced docsTier1Gate and docs-tier1-gate across SDK, API, MCP, and Prisma schema with the docs.gate preference (off default, contracts, all), added docs-gate-contracts and docs-gate-all completion blockers and DOCS_MESSAGES.gateAll, exposed behaviourUnresolved on Run docs debt, updated docs_check output to 'Depth: {depth}. Gate: {gate}.', and wrote the idempotent data migration SQL.
worker:
  harness: antigravity
  account: unknown
  model: Gemini 4 Argon (High)
  effort: high
started: 2026-11-14T20:10:00Z
ended: 2026-11-14T20:30:30Z
attempt: 1
---

# Phase 5 report: Gate preference

## Confirm first

1. **Preference group `docs` in `sdk/src/preferences/definitions.ts` and `sdk/src/preferences/catalog.ts`**:
   - Confirmed present: `sdk/src/preferences/definitions.ts` defines `'docs'` in `PREFERENCE_GROUPS` and `docs: 'Documentation'` in `PREFERENCE_GROUP_LABELS` (lines 5–18).
   - `sdk/src/preferences/catalog.ts` already defines `docs.depth` and `docs.approval` in group `'docs'`.

2. **Every file referencing `docsTier1Gate` or `docs-tier1-gate`** (before edits, excluding `node_modules`, `dist`, and `prisma/migrations`):
   - `sdk/src/types.ts` (lines 4210, 5297)
   - `sdk/src/types.test.ts` (lines 391, 399, 404)
   - `sdk/src/run-finalization-snapshot.ts` (line 45)
   - `sdk/src/delivery-provenance-types.ts` (line 315)
   - `apps/api/prisma/schema/delivery.prisma` (line 988)
   - `apps/api/src/modules/delivery/delivery.policy-defaults.ts` (line 18)
   - `apps/api/src/modules/delivery/delivery.policy-snapshot.ts` (lines 19, 40, 63–66)
   - `apps/api/src/modules/delivery/delivery.policy-service.ts` (lines 31, 65)
   - `apps/api/src/modules/delivery/delivery.schemas.ts` (line 541)
   - `apps/api/src/modules/delivery/delivery.service.ts` (line 525)
   - `apps/api/src/modules/delivery/delivery.completion.ts` (lines 211–212)
   - `apps/api/src/modules/delivery/delivery.context-service.ts` (lines 324, 532)
   - `apps/api/src/modules/delivery/delivery.context-service.test.ts` (lines 350, 355, 358)
   - `apps/api/src/modules/delivery/delivery.run-titles.test.ts` (lines 69, 123)
   - `apps/api/src/modules/delivery/__tests__/delivery.test.ts` (lines 467, 489, 509)
   - `apps/api/src/modules/delivery/__tests__/delivery.completion.test.ts` (lines 353, 368, 385, 402, 455, 477, 499, 503, 506, 1051)
   - `apps/api/src/modules/delivery/delivery.policy-version.test.ts` (lines 96, 104, 110, 118, 124)
   - `apps/api/src/modules/delivery/delivery.policy-schema.test.ts` (lines 40, 46)
   - `mcp/src/schemas.ts` (line 2636)

3. **Table and column name of the `docsTier1Gate` policy field**:
   - Prisma model `ProjectDevelopmentPolicy` in `apps/api/prisma/schema/delivery.prisma` (lines 972–998) maps to table `projects_project_development_policies` (`@@map("projects_project_development_policies")`).
   - Column: `docsTier1Gate Boolean @default(true) @map("docs_tier1_gate")` (`docs_tier1_gate` in PostgreSQL).
   - Tenant linkage: `projects_project_development_policies.tenant_id` references `projects_tenants.id` (`Tenant` in `apps/api/prisma/schema/core.prisma`), which stores `organization_id`.
   - Prior latest migration: `20261114180000_docs_approval`; new migration created at `apps/api/prisma/migrations/20261114200000_docs_gate_preference/migration.sql`.

4. **How preferences are stored in the database for an organization scope**:
   - Prisma model `PreferenceValue` in `apps/api/prisma/schema/preferences.prisma` maps to table `preference_values` (`@@map("preference_values")`) with unique constraint `@@unique([organizationId, key, scopeType, scopeId])`.
   - Columns: `id` (`TEXT PRIMARY KEY`), `organization_id` (`TEXT NOT NULL`), `key` (`TEXT NOT NULL`), `scope_type` (`TEXT NOT NULL`), `scope_id` (`TEXT NOT NULL`), `value` (`JSONB NOT NULL`), `locked` (`BOOLEAN NOT NULL DEFAULT false`), `revision` (`INTEGER NOT NULL DEFAULT 1`), `updated_by` (`TEXT`), `created_at` (`BIGINT NOT NULL`, Unix seconds), `updated_at` (`BIGINT NOT NULL`, Unix seconds).
   - As verified in `apps/api/src/modules/preferences/preferences.service.ts` (`setPreference` / `resolveAll`), for organization-scoped rows `scope_type = 'organization'` and `scope_id = organization_id`, and string preference values are stored as JSONB strings (e.g. `'"contracts"'::jsonb`).

## What Changed

1. **Step 1 — Preference (`sdk/src/preferences/catalog.ts`, `sdk/src/preferences/catalog.test.ts`)**:
   - Added `docs.gate` in group `'docs'`, label `'Documentation completion gate'`, description from `guidance/agent-text.md` §1 (`'Whether open documentation requirements block a Run from completing: off (default), contracts (contract requirements only), or all (contract and behaviour requirements).'`), scopes `['organization', 'team', 'project']`, schema `z.enum(['off', 'contracts', 'all'])`, default `'off'`, `enforced: true`, `agentVisible: true`, `agentLabel: 'docs gate'`, `display: words`.
   - Added unit coverage in `sdk/src/preferences/catalog.test.ts`.

2. **Step 2 — Blocker kinds and message (`sdk/src/delivery-provenance-types.ts`, `sdk/src/docs-rules.ts`)**:
   - Replaced `'docs-tier1-gate'` in `completionBlockerSchema` (`sdk/src/delivery-provenance-types.ts`) with `'docs-gate-contracts'` and `'docs-gate-all'`.
   - Exported `DOCS_GATES = ['off', 'contracts', 'all'] as const`, `type DocsGate`, and `DOCS_MESSAGES.gateAll` (`'Documentation gate (all): {n} behaviour requirement(s) open. Publish or update each page, or record a specific no-impact reason with docs_check.'`) in `sdk/src/docs-rules.ts`.

3. **Step 3 — Completion check (`apps/api/src/modules/docs/docs.requirements.ts`, `apps/api/src/modules/docs/docs.reconcile.ts`, `apps/api/src/modules/delivery/delivery.brief-snapshot.ts`, `apps/api/src/modules/delivery/delivery.completion.ts`, `apps/api/src/modules/delivery/delivery.context-service.ts`, `apps/api/src/modules/delivery/delivery.finalization-service.ts`)**:
   - Added `behaviourUnresolved: open.filter((r) => r.tier === 'behaviour' && !r.reason).map((r) => r.id)` to `docsDebtOf` in `apps/api/src/modules/docs/docs.requirements.ts` and exposed `behaviourUnresolved` and `gate` from `docsDebtForRun` in `apps/api/src/modules/docs/docs.reconcile.ts`.
   - Added `'docs.gate'` to the preference keys snapshotted in `takeBriefSnapshot` (`apps/api/src/modules/delivery/delivery.brief-snapshot.ts`).
   - Updated `resolveHardCompletionBlockers` in `apps/api/src/modules/delivery/delivery.completion.ts` to read the Run's snapshotted `docs.gate` first and fall back to the effective preference (`off` default):
     - Under `contracts` or `all`, adds `{ kind: 'docs-gate-contracts', ids: tier1Unresolved }` when `tier1Unresolved` is non-empty.
     - Under `all`, also adds `{ kind: 'docs-gate-all', ids: behaviourUnresolved }` when `behaviourUnresolved` is non-empty.
     - Under `off`, adds neither.
   - Updated `canTerminate` in `apps/api/src/modules/delivery/delivery.context-service.ts` (both full and compact Run contexts) and `resolveResultCompletionBlockers` so failed, canceled, and interrupted Runs can always terminate regardless of `docs-gate-contracts` or `docs-gate-all`.
   - Mapped `docs-gate-contracts` and `docs-gate-all` to `DOCS_MESSAGES.contractBlocker` and `DOCS_MESSAGES.gateAll` in `apps/api/src/modules/delivery/delivery.finalization-service.ts`.

4. **Step 4 — Removed `docsTier1Gate`**:
   - Removed `docsTier1Gate` from `sdk/src/types.ts`, `sdk/src/run-finalization-snapshot.ts`, `apps/api/src/modules/delivery/delivery.policy-defaults.ts`, `apps/api/src/modules/delivery/delivery.policy-snapshot.ts`, `apps/api/src/modules/delivery/delivery.policy-service.ts`, `apps/api/src/modules/delivery/delivery.schemas.ts`, `apps/api/src/modules/delivery/delivery.service.ts`, `mcp/src/schemas.ts`, and `apps/api/prisma/schema/delivery.prisma`, and regenerated the Prisma client offline (`pnpm --filter @876/projects-api run generate`).

5. **Step 5 — Data migration (`apps/api/prisma/migrations/20261114200000_docs_gate_preference/migration.sql`, `apps/api/prisma/schema/delivery.prisma`)**:
   - Wrote idempotent SQL migration that copies `docs_tier1_gate = true` rows to organization-level `preference_values` (`key = 'docs.gate'`, `value = '"contracts"'::jsonb`) and drops `docs_tier1_gate`.

6. **Step 6 — `docs_check` result (`sdk/src/types/docs-units.ts`, `apps/api/src/modules/docs/docs.units.ts`, `mcp/src/docs-unit-tools.ts`)**:
   - Added `gate: z.enum(DOCS_GATES).default('off')` to `docsCheckUnitsResultSchema`.
   - Resolved `docs.gate` alongside `docs.depth` in `checkUnits` (`apps/api/src/modules/docs/docs.units.ts`).
   - Updated `formatDocsCheck` (`mcp/src/docs-unit-tools.ts`) so the first line of `docs_check` is `Depth: ${depth}. Gate: ${data.gate ?? 'off'}.`.

7. **Step 7 — Architecture doc (`docs/architecture/projects-progressive-documentation.md`)**:
   - Updated the `contract` tier row in the tiers table to state: `Blocks Run completion when docs.gate is contracts or all (off by default); otherwise reported as open debt on the Run. Cannot be dismissed with a no-impact reason.`

## Contracts added or changed

### Preference & SDK contracts

- `docs.gate` preference in `sdk/src/preferences/catalog.ts`: `z.enum(['off', 'contracts', 'all'])`, default `'off'`, scopes `['organization', 'team', 'project']`, `enforced: true`, `agentVisible: true`, `agentLabel: 'docs gate'`.
- `DOCS_GATES = ['off', 'contracts', 'all'] as const`, `type DocsGate`, and `DOCS_MESSAGES.gateAll` in `sdk/src/docs-rules.ts`.
- `completionBlockerSchema` in `sdk/src/delivery-provenance-types.ts`: replaced `'docs-tier1-gate'` with `'docs-gate-contracts' | 'docs-gate-all'`.
- `docsCheckUnitsResultSchema` in `sdk/src/types/docs-units.ts`: added `gate: z.enum(DOCS_GATES).default('off')`.
- Removed `docsTier1Gate` from `trackingPolicySnapshotSchema` (`sdk/src/types.ts`, `sdk/src/run-finalization-snapshot.ts`), `developmentTrackingPolicySchema` (`sdk/src/types.ts`), `updateDevelopmentPolicyBodySchema` (`apps/api/src/modules/delivery/delivery.schemas.ts`), and `development_policy_update` (`mcp/src/schemas.ts`).

### Full Data Migration SQL (`apps/api/prisma/migrations/20261114200000_docs_gate_preference/migration.sql`)

```sql
-- Migrate ProjectDevelopmentPolicy.docsTier1Gate to organization-scoped
-- PreferenceValue rows with key = 'docs.gate' and value = '"contracts"',
-- then drop the docs_tier1_gate column. Idempotent if re-run.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'projects_project_development_policies'
      AND column_name = 'docs_tier1_gate'
  ) THEN
    INSERT INTO "preference_values" (
      "id",
      "organization_id",
      "key",
      "scope_type",
      "scope_id",
      "value",
      "locked",
      "revision",
      "updated_by",
      "created_at",
      "updated_at"
    )
    SELECT DISTINCT
      'pref_' || md5(t."organization_id" || ':docs.gate:organization:' || t."organization_id"),
      t."organization_id",
      'docs.gate',
      'organization',
      t."organization_id",
      '"contracts"'::jsonb,
      false,
      1,
      NULL,
      EXTRACT(EPOCH FROM NOW())::bigint,
      EXTRACT(EPOCH FROM NOW())::bigint
    FROM "projects_project_development_policies" p
    INNER JOIN "projects_tenants" t ON t."id" = p."tenant_id"
    WHERE p."docs_tier1_gate" = true
    ON CONFLICT ("organization_id", "key", "scope_type", "scope_id") DO NOTHING;

    ALTER TABLE "projects_project_development_policies"
      DROP COLUMN IF EXISTS "docs_tier1_gate";
  END IF;
END $$;
```

## Shared-file hunks (for parallel worker merge awareness)

- `sdk/src/docs-templates.ts`: **Not touched**.
- `apps/api/src/modules/docs/docs.requirements.ts`:
  - Hunk 1 (lines 71–79, inside `docsDebtOf`): added `behaviourUnresolved: open.filter((r) => r.tier === 'behaviour' && !r.reason).map((r) => r.id)`.
- `apps/api/src/modules/docs/docs.units.ts`:
  - Hunk 1 (lines 2–17, imports): imported `DOCS_GATES` and `type DocsGate` from `@876/projects/contracts`.
  - Hunk 2 (lines 36–41): added `parseDocsGate(value: unknown): DocsGate | null` right below `parseDocsDepth`.
  - Hunk 3 (lines 116–130, inside `checkUnits`): added `'docs.gate'` to `resolveForProject` keys and parsed `const gate = parseDocsGate(...) ?? 'off'`.
  - Hunk 4 (line 412, inside `checkUnits` return): passed `gate` into `docsCheckUnitsResultSchema.parse({ depth, gate, ... })`.
- `sdk/src/types/docs-units.ts`:
  - Hunk 1 (line 2): imported `DOCS_GATES` from `../docs-rules.js`.
  - Hunk 2 (line 89): added `gate: z.enum(DOCS_GATES).default('off')` to `docsCheckUnitsResultSchema`.
- `mcp/src/docs-unit-tools.ts`:
  - Hunk 1 (line 64, inside `formatDocsCheck`): changed `` `Depth: ${depth}.`, `` to `` `Depth: ${depth}. Gate: ${data.gate ?? 'off'}.`, ``.

## Observed Commands and Results

> Note: Per brief and host constraints (4 GB RAM, no database configured on this server and the real database is shared with production), `prisma migrate` commands, database integration tests, and `tsc` type-checks were not run here. Offline Prisma client generation (`prisma-generate.mjs` with placeholder URL) and unit test suites with `--maxWorkers=1` were run and observed.

| Command                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Result                                                                                                                                              | Status   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `pnpm --filter @876/projects-api run generate`                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `Generated Prisma Client (7.9.1) to ./src/db/generated/prisma in 10.53s` (offline schema codegen)                                                   | Observed |
| `pnpm --filter @876/projects exec vitest run src/preferences src/types.test.ts --maxWorkers=1`                                                                                                                                                                                                                                                                                                                                                                                                   | 4 test files passed (4), 62 tests passed (62) in 3.41s                                                                                              | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.completion.test.ts --maxWorkers=1`                                                                                                                                                                                                                                                                                                                                                                      | 1 test file passed (1), 53 tests passed (53) in 4.53s                                                                                               | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.context-service.test.ts src/modules/delivery/delivery.policy-version.test.ts src/modules/delivery/delivery.policy-schema.test.ts src/modules/delivery/delivery.run-titles.test.ts src/modules/delivery/__tests__/delivery.test.ts src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts src/modules/docs/__tests__/docs.reconcile.test.ts src/modules/docs/__tests__/docs.units.test.ts --maxWorkers=1` | 8 test files passed (8), 145 tests passed (145) in 39.59s                                                                                           | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts --maxWorkers=1`                                                                                                                                                                                                                                                                                                                                                                                                     | 1 test file passed (1), 8 tests passed (8) in 6.96s                                                                                                 | Observed |
| `grep -rn "docsTier1Gate\|docs-tier1-gate" --include=*.ts --include=*.tsx --include=*.prisma . \| grep -v node_modules \| grep -v dist/ \| grep -v prisma/migrations \| grep -v ".claude/worktrees"`                                                                                                                                                                                                                                                                                             | Printed nothing (0 matches in working tree; `.claude/worktrees/agent-a9728cadaec68843d` is an unrelated separate git worktree at commit `5966dca3`) | Observed |
| `pnpm exec prettier --write ...` (32 modified files)                                                                                                                                                                                                                                                                                                                                                                                                                                             | Exit 0                                                                                                                                              | Observed |
| `pnpm exec eslint ...` (31 modified TS files)                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Exit 0 (0 errors, 8 pre-existing warnings)                                                                                                          | Observed |
