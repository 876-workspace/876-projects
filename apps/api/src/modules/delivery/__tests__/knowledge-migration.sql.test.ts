import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

const MIGRATION_PATH = new URL(
  '../../../../prisma/migrations/20261124120000_knowledge_data_model/migration.sql',
  import.meta.url
)

const KNOWLEDGE_SCHEMA_PATH = new URL(
  '../../../../prisma/schema/knowledge.prisma',
  import.meta.url
)

describe('20261124120000_knowledge_data_model migration SQL', () => {
  it('replaces ON DELETE NO ACTION on all five composite FKs with explicit SET NULL and guards check constraints (Blocker 5 & Should fix 7)', async () => {
    const sql = await readFile(MIGRATION_PATH, 'utf8')
    expect(sql).not.toMatch(/ON DELETE NO ACTION/i)
    expect(sql).toContain(
      'FOREIGN KEY ("tenant_id", "brief_revision_id") REFERENCES "projects_brief_revisions"("tenant_id", "id") ON DELETE SET NULL ("brief_revision_id")'
    )
    expect(sql).toContain(
      'FOREIGN KEY ("tenant_id", "decision_id") REFERENCES "projects_decisions"("tenant_id", "id") ON DELETE SET NULL ("decision_id")'
    )
    expect(sql).toContain(
      'FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE SET NULL ("issue_id")'
    )
    expect(sql).toContain(
      'FOREIGN KEY ("tenant_id", "knowledge_source_id") REFERENCES "projects_knowledge_sources"("tenant_id", "id") ON DELETE SET NULL ("knowledge_source_id")'
    )
    expect(sql).toContain(
      'CREATE TRIGGER "projects_issues_clear_differs_statements_trigger"'
    )
    expect(sql).toContain(
      'CREATE TRIGGER "projects_knowledge_sources_detach_glossary_terms_trigger"'
    )
  })

  it('enforces D06 one top-level Brief per phase across all Runs and indexes phase-only keys', async () => {
    const sql = await readFile(MIGRATION_PATH, 'utf8')
    expect(sql).toContain(
      'WINDOW w AS (PARTITION BY b."phase_id" ORDER BY b."created_at", b."id");'
    )
    expect(sql).toContain(
      'OVER (PARTITION BY "phase_id" ORDER BY "created_at", "id")'
    )
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "projects_briefs_phase_root_key" ON "projects_briefs"("phase_id")\n  WHERE "phase_id" IS NOT NULL AND "parent_brief_id" IS NULL;'
    )
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "projects_briefs_phase_key_key" ON "projects_briefs"("phase_id", "key")\n  WHERE "run_id" IS NULL AND "phase_id" IS NOT NULL;'
    )
  })

  it('detaches Git-sourced glossary terms to manual terms on KnowledgeSource/Repository deletion instead of cascading deletion (Should fix 7)', async () => {
    const sql = await readFile(MIGRATION_PATH, 'utf8')
    const prismaSchema = await readFile(KNOWLEDGE_SCHEMA_PATH, 'utf8')
    expect(sql).not.toContain(
      'FOREIGN KEY ("tenant_id", "knowledge_source_id") REFERENCES "projects_knowledge_sources"("tenant_id", "id") ON DELETE CASCADE'
    )
    expect(sql).toContain(
      'FOREIGN KEY ("tenant_id", "knowledge_source_id") REFERENCES "projects_knowledge_sources"("tenant_id", "id") ON DELETE SET NULL ("knowledge_source_id")'
    )
    expect(sql).toContain('SET "source" = \'manual\', "knowledge_source_id" = NULL')
    expect(sql).toContain('BEFORE DELETE ON "projects_knowledge_sources"')
    expect(prismaSchema).toContain(
      'knowledgeSource KnowledgeSource?       @relation(fields: [tenantId, knowledgeSourceId], references: [tenantId, id], onDelete: SetNull)'
    )
  })

  it('folds same-Run chains and cross-Run same-kind phase retries without losing text/notes, advances status/updated_at, and maps canceled Briefs (Blocker 6 & D06)', async () => {
    const sql = await readFile(MIGRATION_PATH, 'utf8')
    expect(sql).toContain('AND p."run_id" IS NOT DISTINCT FROM b."run_id"')
    expect(sql).toContain('AND s."run_id" IS NOT DISTINCT FROM r."run_id"')
    expect(sql).toContain('AND pr."run_id" IS DISTINCT FROM pr.first_run_id')
    // Non-folded successor Briefs keep continuation notes before predecessor columns are dropped.
    expect(sql).toContain('WHERE b."id" NOT IN (SELECT "id" FROM brief_fold)')
    // Newest non-superseded status + updated_at advance.
    expect(sql).toContain("WHERE s2.root_id = l.root_id AND s2.\"status\" <> 'superseded'")
    expect(sql).toContain('"updated_at" = GREATEST(b."updated_at", l_meta."updated_at")')
    // Explicit mapping of canceled/cancelled before status CHECK constraint.
    const canceledIdx = sql.indexOf("WHERE \"status\" IN ('canceled', 'cancelled')")
    const checkIdx = sql.indexOf('ADD CONSTRAINT "projects_briefs_status_check"')
    expect(canceledIdx).toBeGreaterThan(-1)
    expect(checkIdx).toBeGreaterThan(canceledIdx)
  })

  it('keeps earliest issued_at, guarantees close date iff completed, and never folds across parent and child', async () => {
    const sql = await readFile(MIGRATION_PATH, 'utf8')
    expect(sql).toContain('AND p."parent_brief_id" IS NOT DISTINCT FROM b."parent_brief_id"')
    expect(sql).toContain('AND s."parent_brief_id" IS NOT DISTINCT FROM r."parent_brief_id"')
    expect(sql).toContain('AND b."parent_brief_id" IS DISTINCT FROM p."id"')
    expect(sql).toContain('AND s."parent_brief_id" IS DISTINCT FROM c."id"')
    expect(sql).toContain('MIN(s2."issued_at") AS earliest_issued_at')
    expect(sql).toContain('"issued_at" = l_agg.earliest_issued_at')
    expect(sql).toContain('WHERE "status" = \'completed\' AND "closed_at" IS NULL;')
    expect(sql).toContain('WHERE "status" <> \'completed\' AND "closed_at" IS NOT NULL;')
    // S10: cross-Run fold advances surviving run_id & step_id to the latest folded Run after DELETE, with (run_id, key) collision fallback.
    const deleteFoldIdx = sql.indexOf('DELETE FROM "projects_briefs" WHERE "id" IN (SELECT "id" FROM brief_fold);')
    const advanceRunIdx = sql.indexOf('WHEN a.next_run_id IS NOT NULL')
    expect(deleteFoldIdx).toBeGreaterThan(-1)
    expect(advanceRunIdx).toBeGreaterThan(deleteFoldIdx)
    expect(sql).toContain('"step_id" = a.next_step_id')
    expect(sql).toContain('WHERE o."run_id" = a.next_run_id')
    // R3-N2: two survivors advancing into the same Run must not keep one shared key.
    expect(sql).toContain(
      'AND (a2.current_key = a.current_key OR a2.latest_key = a.current_key)'
    )
  })

  it('uses CREATE OR REPLACE, transaction-safe temp tables, and IF EXISTS drops (Finding 11)', async () => {
    const sql = await readFile(MIGRATION_PATH, 'utf8')
    expect(sql).toContain('CREATE OR REPLACE FUNCTION pg_temp.uuidv7_hex()')
    expect(sql).not.toContain('ON COMMIT DROP')
    expect(sql).toContain('DROP TABLE IF EXISTS pg_temp.brief_fold;')
    expect(sql).toContain('DROP TABLE IF EXISTS pg_temp.brief_revision_seed;')
    expect(sql).toContain('DROP TABLE IF EXISTS pg_temp.dependency_map;')
    expect(sql).toContain(
      'DROP CONSTRAINT IF EXISTS "projects_briefs_predecessor_brief_id_fkey"'
    )
    expect(sql).toContain(
      'DROP INDEX IF EXISTS "projects_briefs_tenant_id_predecessor_brief_id_idx"'
    )
    expect(sql).toContain(
      'DROP CONSTRAINT IF EXISTS "projects_project_members_project_id_fkey"'
    )
    expect(sql).toContain(
      'DROP CONSTRAINT IF EXISTS "projects_project_members_role_check"'
    )
  })
})
