import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'

const db = new Client({
  connectionString:
    'postgresql://postgres@127.0.0.1:55438/docs_refinement_test',
})
await db.connect()
try {
  await db.query('BEGIN')
  // Recreate the pre-switch pin boundary inside this rolled-back fixture,
  // even when the isolated database already has the final constraints.
  await db.query(`
    ALTER TABLE projects_runs DROP CONSTRAINT IF EXISTS projects_runs_plan_page_id_fkey;
    ALTER TABLE projects_runs DROP CONSTRAINT IF EXISTS projects_runs_plan_revision_id_plan_page_id_fkey;
    ALTER TABLE projects_runs DROP CONSTRAINT IF EXISTS projects_runs_plan_revision_requires_plan;
    ALTER TABLE projects_run_plan_adoptions DROP CONSTRAINT IF EXISTS projects_run_plan_adoptions_plan_page_id_fkey;
    ALTER TABLE projects_run_plan_adoptions DROP CONSTRAINT IF EXISTS projects_run_plan_adoptions_plan_revision_id_plan_page_id_fkey;
    ALTER TABLE projects_run_tasks DROP CONSTRAINT IF EXISTS projects_run_tasks_plan_page_id_fkey;
    DROP INDEX IF EXISTS projects_plan_revisions_id_plan_id_key;
    ALTER TABLE projects_run_tasks ADD CONSTRAINT projects_run_tasks_plan_page_id_fkey
      FOREIGN KEY (plan_page_id) REFERENCES projects_wiki_pages(id);
  `)
  await db.query(`
    INSERT INTO projects_tenants (id,organization_id,created_at,updated_at) VALUES ('extract_t','extract_org',1,1);
    INSERT INTO projects_projects (id,tenant_id,name,key,slug,created_at,updated_at) VALUES ('extract_p','extract_t','Extraction','EXT','extract',1,1);
    INSERT INTO projects_issues (id,tenant_id,project_id,number,identifier,title,created_at,updated_at) VALUES ('extract_i','extract_t','extract_p',1,'EXT-1','Preserve records',1,1);
    INSERT INTO projects_wiki_pages (id,tenant_id,project_id,slug,title,kind,current_revision_id,created_at,updated_at,issue_id)
      VALUES ('extract_w','extract_t','extract_p','wiki-plan','Plan','issue-plan','extract_wr',1,1,'extract_i');
    INSERT INTO projects_wiki_revisions (id,tenant_id,page_id,title,body,created_at)
      VALUES ('extract_wr','extract_t','extract_w','Plan','Wiki revision α\nBody',1);
    INSERT INTO projects_docs_pages (id,tenant_id,project_id,key,title,mode,audience,lifecycle,plan_kind,published_revision_id,created_at,updated_at)
      VALUES ('extract_d','extract_t','extract_p','native-plan','Native','overview','internal','archived','issue-plan','extract_dr',1,1);
    INSERT INTO projects_docs_revisions (id,tenant_id,project_id,page_id,drafted_by_kind,plan_revision_number,created_at)
      VALUES ('extract_dr','extract_t','extract_p','extract_d','user',1,1);
    INSERT INTO projects_docs_revision_sections (id,revision_id,key,title,"order",owner,version,body_markdown)
      VALUES ('extract_ds','extract_dr','body','Native',0,'authored',1,'Native revision β\nBody');
    INSERT INTO projects_runs (id,tenant_id,issue_id,project_id,number,title,targets,plan_page_id,plan_revision_id,created_at,updated_at)
      VALUES ('extract_r','extract_t','extract_i','extract_p',1,'Run','{}','extract_w','extract_wr',1,1);
    INSERT INTO projects_run_tasks (id,tenant_id,project_id,issue_id,title,plan_page_id,created_at,updated_at)
      VALUES ('extract_task','extract_t','extract_p','extract_i','Task','extract_w',1,1);
    INSERT INTO projects_run_plan_adoptions (id,tenant_id,run_id,sequence,plan_page_id,plan_revision_id,relation,adopted_at)
      VALUES ('extract_a','extract_t','extract_r',1,'extract_w','extract_wr','adopted',1);
  `)
  const sql = await readFile(
    new URL(
      '../prisma/migrations/20261017190000_docs_plans_domain/migration.sql',
      import.meta.url
    ),
    'utf8'
  )
  const backfill = sql.slice(sql.indexOf('-- Backfill B1:'))
  const snapshot = async () =>
    (
      await db.query(`
    SELECT 'plans' AS kind, jsonb_agg(to_jsonb(p) ORDER BY p.id) AS rows FROM projects_plans p WHERE tenant_id = 'extract_t'
    UNION ALL SELECT 'revisions', jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM projects_plan_revisions r WHERE tenant_id = 'extract_t'
    UNION ALL SELECT 'associations', jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM projects_plan_associations a WHERE tenant_id = 'extract_t'
    ORDER BY kind
  `)
    ).rows
  await db.query(backfill)
  const first = await snapshot()
  await db.query(backfill)
  assert.deepEqual(await snapshot(), first, 'Backfill must be idempotent')
  const verified = (
    await db.query(`
    SELECT p.id, encode(sha256(convert_to(p.body_markdown,'UTF8')),'hex') AS actual,
      encode(sha256(convert_to(s.body,'UTF8')),'hex') AS expected
    FROM projects_plan_revisions p JOIN (
      SELECT id, body FROM projects_wiki_revisions WHERE id = 'extract_wr'
      UNION ALL SELECT revision_id, body_markdown FROM projects_docs_revision_sections WHERE revision_id = 'extract_dr'
    ) s ON s.id = p.id ORDER BY p.id
  `)
  ).rows
  assert.equal(verified.length, 2)
  assert.ok(
    verified.every((row) => row.actual === row.expected),
    'Revision body hashes must match'
  )
  for (const table of [
    'projects_runs',
    'projects_run_tasks',
    'projects_run_plan_adoptions',
  ]) {
    const revision =
      table === 'projects_run_tasks' ? 'NULL' : 'r.plan_revision_id'
    const { rows } =
      await db.query(`SELECT r.plan_page_id, ${revision} AS plan_revision_id, p.id AS plan, v.id AS revision
      FROM ${table} r LEFT JOIN projects_plans p ON p.id = r.plan_page_id
      LEFT JOIN projects_plan_revisions v ON v.id = ${revision} AND v.plan_id = p.id WHERE r.tenant_id = 'extract_t'`)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].plan_page_id, rows[0].plan)
    assert.equal(rows[0].plan_revision_id, rows[0].revision)
  }
  const sourceCounts = (
    await db.query(`SELECT
    (SELECT count(*)::int FROM projects_wiki_pages WHERE tenant_id = 'extract_t') AS wiki,
    (SELECT count(*)::int FROM projects_docs_pages WHERE tenant_id = 'extract_t') AS docs`)
  ).rows[0]
  assert.deepEqual(sourceCounts, { wiki: 1, docs: 1 })
  await db.query(
    await readFile(
      new URL(
        '../prisma/migrations/20261018020000_plan_pin_integrity/migration.sql',
        import.meta.url
      ),
      'utf8'
    )
  )
  await db.query(
    await readFile(
      new URL(
        '../prisma/migrations/20261018050000_canonical_plan_pins/migration.sql',
        import.meta.url
      ),
      'utf8'
    )
  )
  for (const table of [
    'projects_runs',
    'projects_run_tasks',
    'projects_run_plan_adoptions',
  ]) {
    const pins = await db.query(
      `SELECT plan_id FROM ${table} WHERE tenant_id = 'extract_t'`
    )
    assert.deepEqual(pins.rows, [{ plan_id: 'extract_w' }])
  }
  console.log(
    JSON.stringify({
      plans: 2,
      revisions: 2,
      matchingBodyHashes: 2,
      preservedPins: 3,
      orphanPins: 0,
      idempotent: true,
      canonicalPinIds: true,
      sourceRowsRetained: true,
    })
  )
} finally {
  await db.query('ROLLBACK')
  await db.end()
}
