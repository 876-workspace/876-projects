import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

const MIGRATION_PATH = new URL(
  '../../../../prisma/migrations/20261124120000_knowledge_data_model/migration.sql',
  import.meta.url
)

describe('20261124120000_knowledge_data_model migration SQL', () => {
  it('replaces ON DELETE NO ACTION on all five composite FKs with explicit SET NULL or CASCADE and guards differs check (Blocker 5)', async () => {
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
      'FOREIGN KEY ("tenant_id", "knowledge_source_id") REFERENCES "projects_knowledge_sources"("tenant_id", "id") ON DELETE CASCADE'
    )
    expect(sql).toContain(
      'CREATE TRIGGER "projects_issues_clear_differs_statements_trigger"'
    )
  })

  it('scopes brief_fold to the same Run, preserves continuation notes for non-folded Briefs, advances status/updated_at, and maps canceled Briefs (Blocker 6)', async () => {
    const sql = await readFile(MIGRATION_PATH, 'utf8')
    expect(sql).toContain('AND p."run_id" IS NOT DISTINCT FROM b."run_id"')
    expect(sql).toContain('AND s."run_id" IS NOT DISTINCT FROM r."run_id"')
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
