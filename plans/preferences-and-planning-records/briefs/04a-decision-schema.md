# Phase 4a: Decision schema, revisions and references tables (migration with backfill)

Size: S. Worker: **Claude Code Sonnet subagent, medium effort** (data migration on existing rows). Parent: `briefs/04-decisions.md`, section "Data (04a)". Depends on nothing.

## Goal

The database holds Decision numbers, ADR fields, decision outcome attribution, revisions and references. Every existing Decision is backfilled with its project, number and revision 1. Proven by the migration applying cleanly to the test database and the integration test below.

## Context

- `apps/api/prisma/schema/delivery.prisma`: `model Decision` (~369–399), `@@map("projects_decisions")`, columns as listed in the parent brief. Tenant relation pattern: `tenant Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)`. Adding relations from `Decision` to new models also needs back-relation fields on `Tenant` (`apps/api/prisma/schema/tenant.prisma`). Check how other delivery models do it (for example `ExecutionNotice`) and follow the pattern exactly.
- Table names: runs `projects_runs`, plans `projects_plans`, plan phases `projects_plan_phases`. Each has `id` and `project_id`.
- `apps/api/src/platform/ids.ts`: `ENTITY_PREFIXES` includes `decision: 'impdec_'`.
- Latest migration at planning time: `20261109010000_execution_notices`. Phase 1a adds `20261109120000_…`. Use the timestamp below.
- DB test container: `876-projects-issues-test-postgres` (127.0.0.1:55438); delivery suite `pnpm test:api:delivery-db` (shared rules §5).

## Scope

You may change only: `apps/api/prisma/schema/delivery.prisma` (the `Decision` model and two new models), `apps/api/prisma/schema/tenant.prisma` (back-relations only), `apps/api/prisma/migrations/20261109130000_decision_records/migration.sql` (new), `apps/api/src/platform/ids.ts` (two prefixes), the generated Prisma client, and one new integration test file `apps/api/src/modules/delivery/delivery.decision-migration.integration.test.ts` (match the naming and config of the existing delivery-db integration tests; check `apps/api/vitest.delivery-db.config.ts` for its include pattern).

## Steps

1. **Prisma `Decision`**: add, after `supersededById`:

```prisma
  projectId            String? @map("project_id")
  number               Int?
  contextMarkdown      String  @default("") @map("context_markdown")
  alternatives         Json    @default("[]")
  consequencesMarkdown String  @default("") @map("consequences_markdown")
  verificationMarkdown String  @default("") @map("verification_markdown")
  decidedAt            BigInt? @map("decided_at")
  decidedByUserId      String? @map("decided_by_user_id")
  decidedByExecutionId String? @map("decided_by_execution_id")
  provenance           String  @default("native")
  sourceRef            String? @map("source_ref")
  currentRevision      Int     @default(1) @map("current_revision")
```

Add relations `revisions DecisionRevision[]` and `references DecisionReference[]`, and the index `@@index([tenantId, projectId, status])`. The partial unique indexes on `number` exist only in SQL (Prisma cannot express them); add a comment above the model: `/// number is unique per plan_id (or per project_id when plan_id is null); enforced by partial unique indexes in migration 20261109130000_decision_records.`

2. **New models** (same file, after `Decision`):

```prisma
/// Text history of a Decision. Revision 1 is the original text.
model DecisionRevision {
  id                   String   @id
  tenantId             String   @map("tenant_id")
  decisionId           String   @map("decision_id")
  revision             Int
  title                String
  decisionMarkdown     String   @map("decision_markdown")
  rationaleMarkdown    String   @map("rationale_markdown")
  contextMarkdown      String   @map("context_markdown")
  alternatives         Json
  consequencesMarkdown String   @map("consequences_markdown")
  verificationMarkdown String   @map("verification_markdown")
  note                 String?
  createdByUserId      String?  @map("created_by_user_id")
  createdByExecutionId String?  @map("created_by_execution_id")
  createdAt            BigInt   @map("created_at")

  tenant   Tenant   @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  decision Decision @relation(fields: [decisionId], references: [id], onDelete: Cascade)

  @@unique([decisionId, revision])
  @@index([tenantId, decisionId])
  @@map("projects_decision_revisions")
}

/// A link from a Decision to what it governs or relates to. Targets are
/// referenced by opaque id (no foreign key), so links can point at any record.
model DecisionReference {
  id                   String  @id
  tenantId             String  @map("tenant_id")
  decisionId           String  @map("decision_id")
  targetType           String  @map("target_type")
  targetId             String  @map("target_id")
  targetBlockId        String  @default("") @map("target_block_id")
  relation             String
  pinnedRevision       Int?    @map("pinned_revision")
  provenance           String  @default("native")
  createdByUserId      String? @map("created_by_user_id")
  createdByExecutionId String? @map("created_by_execution_id")
  createdAt            BigInt  @map("created_at")

  tenant   Tenant   @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  decision Decision @relation(fields: [decisionId], references: [id], onDelete: Cascade)

  @@unique([decisionId, targetType, targetId, targetBlockId, relation])
  @@index([tenantId, targetType, targetId])
  @@map("projects_decision_references")
}
```

3. **Migration** `apps/api/prisma/migrations/20261109130000_decision_records/migration.sql`. Write it to match the Prisma diff: generate the expected DDL with `pnpm --filter @876/projects-api exec prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema --script` if that command works on this host with the shadow database settings in the repo. Otherwise write it by hand, following the existing migrations' naming of constraints and indexes. Then add, **after** the DDL and before the unique number indexes, this backfill:

```sql
-- Backfill: project of each Decision (run, then plan, then phase).
UPDATE "projects_decisions" d SET "project_id" = r."project_id"
  FROM "projects_runs" r WHERE d."run_id" = r."id" AND d."project_id" IS NULL;
UPDATE "projects_decisions" d SET "project_id" = p."project_id"
  FROM "projects_plans" p WHERE d."plan_id" = p."id" AND d."project_id" IS NULL;
UPDATE "projects_decisions" d SET "project_id" = ph."project_id"
  FROM "projects_plan_phases" ph WHERE d."phase_id" = ph."id" AND d."project_id" IS NULL;

-- Backfill: numbers per plan, else per project, in creation order.
UPDATE "projects_decisions" d SET "number" = n.rn FROM (
  SELECT "id", ROW_NUMBER() OVER (
    PARTITION BY COALESCE("plan_id", 'project:' || COALESCE("project_id", "tenant_id"))
    ORDER BY "created_at", "id") AS rn
  FROM "projects_decisions") n
WHERE d."id" = n."id";

-- Backfill: when accepted or rejected Decisions were decided.
UPDATE "projects_decisions" SET "decided_at" = "updated_at"
  WHERE "status" IN ('accepted', 'rejected') AND "decided_at" IS NULL;

-- Backfill: revision 1 for every Decision.
INSERT INTO "projects_decision_revisions" ("id", "tenant_id", "decision_id", "revision", "title",
  "decision_markdown", "rationale_markdown", "context_markdown", "alternatives",
  "consequences_markdown", "verification_markdown", "note", "created_by_user_id",
  "created_by_execution_id", "created_at")
SELECT 'impdecrev_' || replace(gen_random_uuid()::text, '-', ''), "tenant_id", "id", 1, "title",
  "decision_markdown", "rationale_markdown", '', '[]'::jsonb, '', '', NULL, "created_by_user_id",
  "created_by_execution_id", "created_at"
FROM "projects_decisions";

CREATE UNIQUE INDEX "projects_decisions_plan_number_key"
  ON "projects_decisions"("plan_id", "number") WHERE "plan_id" IS NOT NULL;
CREATE UNIQUE INDEX "projects_decisions_project_number_key"
  ON "projects_decisions"("project_id", "number") WHERE "plan_id" IS NULL;
```

`gen_random_uuid()` needs PostgreSQL 13 or later. Check that an existing migration already uses it (`grep -rln gen_random_uuid apps/api/prisma/migrations`). If none does, use `md5(random()::text || clock_timestamp()::text)` for the suffix instead and say so in the report.

4. `ids.ts`: add `decisionRevision: 'impdecrev_'` and `decisionReference: 'impdecref_'` next to `decision`.
5. Run `pnpm --filter @876/projects-api generate`.

## Tests to write

`delivery.decision-migration.integration.test.ts` (delivery-db config). After the suite's normal setup, which applies migrations to the scratch database, insert rows through Prisma and assert:

1. A new Decision row gets `contextMarkdown = ''`, `alternatives = []`, `provenance = 'native'` and `currentRevision = 1` defaults.
2. Two Decisions with the same `planId` and `number` violate the unique index. The same number in different plans is fine. With `planId` null, the uniqueness is per `projectId`.
3. A `DecisionReference` duplicate on `(decisionId, targetType, targetId, targetBlockId, relation)` fails, while the same target with a different relation succeeds.
4. Deleting a Decision cascades to its revisions and references.

Testing the backfill SQL itself needs pre-migration rows. Run the backfill statements a second time against rows you inserted with `number` and `project_id` null, and assert the results. They are idempotent for the `project_id`, `decided_at` and number steps; skip the revision insert in this check.

## Done when

- `pnpm --filter @876/projects-api generate` exits 0. Observed.
- `pnpm test:api:delivery-db -- <your test file>` passes (check the script's argument passing; list the exact command). Observed, or "could not run here" if the container is down.
- The full delivery-db suite still passes. Observed or "could not run here".
- Only files in Scope changed.

## Not in this brief

Service logic (04b and later). Do not change `createDecision` or any other code path. Existing code compiles because every new column has a default or is nullable.

## Report

`plans/preferences-and-planning-records/reports/04a-decision-schema-report.md`. Worker block: `claude-code / claude2 / sonnet / medium`.
