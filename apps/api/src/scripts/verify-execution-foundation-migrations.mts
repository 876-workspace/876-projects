import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { Pool } from 'pg'

// Never accept a production URL: this program creates the legacy fixture in
// a separate disposable database and applies the actual checked-in SQL.
const url =
  process.env.PROJECTS_LEGACY_TEST_DATABASE_URL ??
  'postgresql://postgres@127.0.0.1:55438/legacy_test'
const target = new URL(url)
if (
  target.hostname !== '127.0.0.1' ||
  target.port !== '55438' ||
  target.pathname !== '/legacy_test'
)
  throw new Error('Requires isolated loopback legacy_test on port 55438')
const pool = new Pool({ connectionString: url })
const root = new URL('../../prisma/migrations/', import.meta.url)
const migrations = (await readdir(root))
  .filter((name) => /^\d/.test(name))
  .sort()
try {
  for (const name of migrations.filter((name) => name < '20261007000000'))
    await pool.query(
      await readFile(new URL(`${name}/migration.sql`, root), 'utf8')
    )
  await pool.query(`
    INSERT INTO projects_tenants(id,organization_id,created_at,updated_at) VALUES('legacy_tenant','legacy_org',1,1);
    INSERT INTO projects_projects(id,tenant_id,name,key,slug,created_at,updated_at) VALUES('legacy_project','legacy_tenant','Legacy','LEG','legacy',1,1);
    INSERT INTO projects_issues(id,tenant_id,project_id,number,identifier,title,created_at,updated_at) VALUES('legacy_issue','legacy_tenant','legacy_project',1,'LEG-1','Legacy',1,1);
    INSERT INTO projects_implementation_runs(id,tenant_id,project_id,issue_id,number,title,status,targets,created_at,updated_at)
      VALUES('legacy_run1','legacy_tenant','legacy_project','legacy_issue',1,'First','completed','{}',1,2),('legacy_run2','legacy_tenant','legacy_project','legacy_issue',2,'Second','implementing','{}',2,3);
    INSERT INTO projects_implementation_steps(id,tenant_id,run_id,key,title,status,created_at,updated_at) VALUES('legacy_step','legacy_tenant','legacy_run1','old-phase','Old phase','running',1,2);
    INSERT INTO projects_implementation_briefs(id,tenant_id,run_id,key,title,body_markdown,scope_paths,forbidden_paths,created_at,updated_at) VALUES('legacy_brief','legacy_tenant','legacy_run1','worker','Worker','Legacy brief','{}','{}',1,2);
    INSERT INTO projects_agent_executions(id,tenant_id,run_id,brief_id,role,status,raw_model_identifier,created_at,updated_at) VALUES('legacy_execution','legacy_tenant','legacy_run1','legacy_brief','implementer','completed','unknown-historical-model',1,2);
    INSERT INTO projects_agent_execution_reports(id,tenant_id,execution_id,sequence,kind,status,outcome,title,body_markdown,submitted_at,created_at,updated_at) VALUES('legacy_report','legacy_tenant','legacy_execution',1,'implementation','final','completed','Legacy report','Preserve exact historical body',2,1,2);
    INSERT INTO projects_verification_checks(id,tenant_id,run_id,name,kind,status,created_at,updated_at) VALUES('legacy_check','legacy_tenant','legacy_run1','Old check','unit-test','passed',1,2);
    INSERT INTO work_item_development_links(id,tenant_id,work_item_id,kind,url,external_id,implementation_run_id,created_at,updated_at) VALUES('legacy_link','legacy_tenant','legacy_issue','pull-request','https://example.test/pr/1','1','legacy_run1',1,2);
    INSERT INTO projects_wiki_pages(id,tenant_id,project_id,slug,title,implementation_run_id,kind,created_at,updated_at)
      VALUES('legacy_page_a','legacy_tenant','legacy_project','a','First plan','legacy_run1','implementation-plan',0,10),
      ('legacy_page_b','legacy_tenant','legacy_project','b','Duplicate first plan','legacy_run1','implementation-plan',1,10),
      ('legacy_page_c','legacy_tenant','legacy_project','c','Second plan','legacy_run2','implementation-plan',2,11);
    INSERT INTO projects_wiki_revisions(id,tenant_id,page_id,title,body,created_at)
      VALUES('legacy_rev_a','legacy_tenant','legacy_page_a','First plan','First body',0),
      ('legacy_rev_b','legacy_tenant','legacy_page_b','Duplicate first plan','Duplicate body',1),
      ('legacy_rev_c','legacy_tenant','legacy_page_c','Second plan','Second body',2);
  `)
  const added = migrations.filter((name) => name >= '20261007000000')
  for (const name of added)
    await pool.query(
      await readFile(new URL(`${name}/migration.sql`, root), 'utf8')
    )
  const pages = (
    await pool.query(
      'SELECT id, issue_id, implementation_plan_status FROM projects_wiki_pages ORDER BY id'
    )
  ).rows
  assert.equal(pages.length, 3)
  assert.ok(pages.every((page) => page.issue_id === 'legacy_issue'))
  assert.deepEqual(
    pages.map((page) => page.implementation_plan_status),
    ['superseded', 'superseded', 'active']
  )
  const runs = (
    await pool.query(
      'SELECT id, plan_page_id, plan_revision_id, harness_session_id FROM projects_implementation_runs ORDER BY id'
    )
  ).rows
  assert.deepEqual(runs, [
    {
      id: 'legacy_run1',
      plan_page_id: 'legacy_page_b',
      plan_revision_id: 'legacy_rev_b',
      harness_session_id: null,
    },
    {
      id: 'legacy_run2',
      plan_page_id: 'legacy_page_c',
      plan_revision_id: 'legacy_rev_c',
      harness_session_id: null,
    },
  ])
  assert.equal(
    (
      await pool.query(
        'SELECT body_markdown FROM projects_agent_execution_reports'
      )
    ).rows[0].body_markdown,
    'Preserve exact historical body'
  )
  assert.equal(
    (await pool.query('SELECT status FROM projects_implementation_steps'))
      .rows[0].status,
    'running'
  )
  for (const table of [
    'projects_implementation_briefs',
    'projects_agent_executions',
    'projects_agent_execution_reports',
    'projects_verification_checks',
    'work_item_development_links',
  ])
    assert.equal(
      (await pool.query(`SELECT count(*)::int AS count FROM ${table}`)).rows[0]
        .count,
      1
    )
  assert.ok(
    (
      await pool.query(
        'SELECT count(*)::int AS count FROM projects_ai_harnesses'
      )
    ).rows[0].count > 0
  )
  // Re-running seed statements must not duplicate the catalog.
  const seed = await readFile(
    new URL('20261007000000_execution_foundation_phase1/migration.sql', root),
    'utf8'
  )
  const inserts = seed.slice(seed.indexOf('INSERT INTO'))
  await pool.query(inserts)
  assert.equal(
    (
      await pool.query(
        'SELECT count(*)::int AS count FROM projects_ai_providers WHERE key = $1',
        ['openai']
      )
    ).rows[0].count,
    1
  )
  console.log(
    JSON.stringify({
      result: 'passed',
      baselineMigrations: migrations.length - added.length,
      addedMigrations: added.length,
      legacyPlans: 3,
      terminalRunActiveStepsPreservedForAuditedRepair: 1,
    })
  )
} finally {
  await pool.end()
}
