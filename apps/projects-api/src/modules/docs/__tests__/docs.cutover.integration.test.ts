import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Pool } from 'pg'

// M6 Wiki-cutover regression coverage. Runs the committed migration SQL
// files against an isolated scratch database (never the shared docs_test /
// plans_test databases) and proves the purge semantics:
//
//   * every Wiki original and every Wiki-imported Docs copy is deleted,
//     including imported copies that carry plan_kind;
//   * native Docs pages, revisions, history, pins and adoptions survive;
//   * only references that point at discarded pages/revisions are cleared;
//   * no Wiki content is transferred into surviving Docs records.
//
// The scratch database is created and dropped by this file on the disposable
// loopback Postgres (127.0.0.1:55438). Anything else refuses to run.

const HOST = '127.0.0.1'
const PORT = 55438
const SCRATCH_DB = 'docs_cutover_test'

function scratchUrl(db = SCRATCH_DB): string {
  const url = `postgresql://postgres@${HOST}:${PORT}/${db}`
  const target = new URL(url)
  if (
    target.hostname !== HOST ||
    target.port !== String(PORT) ||
    (target.pathname !== `/${SCRATCH_DB}` && target.pathname !== '/postgres')
  )
    throw new Error(
      'Cutover tests are limited to the isolated loopback scratch database.'
    )
  return url
}

function migrationSql(name: string): string {
  const here = dirname(fileURLToPath(import.meta.url))
  return readFileSync(
    resolve(here, `../../../../prisma/migrations/${name}/migration.sql`),
    'utf8'
  )
}

async function tableExists(db: Pool, table: string): Promise<boolean> {
  const { rows } = await db.query('SELECT to_regclass($1) AS oid', [table])
  return rows[0].oid !== null
}

async function columnExists(
  db: Pool,
  table: string,
  column: string
): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = $2`,
    [table, column]
  )
  return rows.length > 0
}

// Representative pre-M6 slice: the tables and constraints the cutover
// touches, with production FK behaviors (page-child cascades, Wiki cascades,
// the RunTask plan-pin SET NULL safety net).
async function buildPreM6Schema(db: Pool): Promise<void> {
  await db.query(`
CREATE TABLE "projects_docs_pages" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "mode" TEXT NOT NULL,
  "audience" TEXT NOT NULL,
  "parent_page_id" TEXT REFERENCES "projects_docs_pages"("id") ON DELETE SET NULL,
  "published_revision_id" TEXT,
  "plan_kind" TEXT,
  "plan_status" TEXT,
  "wiki_issue_id" TEXT,
  "wiki_run_id" TEXT,
  "wiki_source_id" TEXT,
  "wiki_current_revision_id" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL
);
CREATE TABLE "projects_docs_revisions" (
  "id" TEXT PRIMARY KEY,
  "page_id" TEXT NOT NULL REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE,
  "wiki_source_ref" TEXT,
  "created_at" BIGINT NOT NULL
);
CREATE TABLE "projects_docs_sections" (
  "id" TEXT PRIMARY KEY,
  "page_id" TEXT NOT NULL REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE
);
CREATE TABLE "projects_docs_aliases" (
  "id" TEXT PRIMARY KEY,
  "alias" TEXT NOT NULL,
  "page_id" TEXT NOT NULL REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE
);
CREATE TABLE "projects_docs_search_documents" (
  "id" TEXT PRIMARY KEY,
  "page_id" TEXT NOT NULL REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL
);
CREATE TABLE "projects_docs_page_links" (
  "id" TEXT PRIMARY KEY,
  "page_id" TEXT NOT NULL REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE,
  "target_type" TEXT NOT NULL,
  "target_id" TEXT NOT NULL,
  "wiki_source_id" TEXT
);
CREATE TABLE "projects_docs_navigation" (
  "id" TEXT PRIMARY KEY,
  "page_id" TEXT UNIQUE NOT NULL REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE
);
CREATE TABLE "projects_docs_publications" (
  "id" TEXT PRIMARY KEY,
  "page_id" TEXT NOT NULL REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE,
  "revision_id" TEXT NOT NULL
);
CREATE TABLE "projects_runs" (
  "id" TEXT PRIMARY KEY,
  "plan_page_id" TEXT,
  "plan_revision_id" TEXT
);
CREATE TABLE "projects_run_tasks" (
  "id" TEXT PRIMARY KEY,
  "plan_page_id" TEXT
);
CREATE TABLE "projects_run_plan_adoptions" (
  "id" TEXT PRIMARY KEY,
  "run_id" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "plan_page_id" TEXT NOT NULL,
  "plan_revision_id" TEXT NOT NULL,
  "relation" TEXT NOT NULL
);
CREATE TABLE "projects_software_entities" (
  "id" TEXT PRIMARY KEY,
  "doc_page_id" TEXT
);
CREATE TABLE "projects_software_entity_links" (
  "id" TEXT PRIMARY KEY,
  "entity_id" TEXT NOT NULL,
  "subject_type" TEXT NOT NULL,
  "subject_id" TEXT NOT NULL,
  "relation" TEXT NOT NULL
);
CREATE TABLE "projects_wiki_pages" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL
);
CREATE UNIQUE INDEX "projects_wiki_pages_tenant_project_id_key"
  ON "projects_wiki_pages" ("tenant_id", "project_id", "id");
CREATE TABLE "projects_wiki_revisions" (
  "id" TEXT PRIMARY KEY,
  "page_id" TEXT NOT NULL REFERENCES "projects_wiki_pages"("id") ON DELETE CASCADE,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL
);
CREATE TABLE "projects_wiki_page_associations" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "page_id" TEXT NOT NULL,
  "target_type" TEXT NOT NULL,
  "target_id" TEXT NOT NULL,
  FOREIGN KEY ("tenant_id", "project_id", "page_id")
    REFERENCES "projects_wiki_pages" ("tenant_id", "project_id", "id") ON DELETE CASCADE
);
CREATE TABLE "projects_wiki_plan_metadata" (
  "page_id" TEXT PRIMARY KEY REFERENCES "projects_wiki_pages"("id") ON DELETE CASCADE,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft'
);
CREATE TABLE "projects_wiki_plan_supersessions" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "successor_id" TEXT NOT NULL,
  "predecessor_ids" TEXT[] NOT NULL,
  CONSTRAINT "projects_plan_successor_fk" FOREIGN KEY ("tenant_id", "project_id", "successor_id")
    REFERENCES "projects_wiki_pages" ("tenant_id", "project_id", "id") ON DELETE CASCADE
);
CREATE TABLE "projects_client_grants" (
  "id" TEXT PRIMARY KEY,
  "allow_wiki" BOOLEAN NOT NULL DEFAULT true
);
ALTER TABLE "projects_run_tasks"
  ADD CONSTRAINT "projects_run_tasks_plan_page_id_fkey" FOREIGN KEY ("plan_page_id")
  REFERENCES "projects_wiki_pages"("id") ON DELETE SET NULL;
`)
}

// One Wiki original with full derived rows, one imported Wiki plan copy
// (plan_kind set: the shape the first M6 wrongly preserved), one imported
// non-plan copy, and one native Docs plan. Pins and adoptions cover all
// three lineages. Wiki-only marker text must never leak into survivors.
async function seedPreM6Fixture(db: Pool): Promise<void> {
  await db.query(`
INSERT INTO "projects_wiki_pages" ("id", "tenant_id", "project_id", "slug", "title")
VALUES ('wiki-page-1', 'ten-1', 'prj-1', 'legacy', 'Legacy wiki page');
INSERT INTO "projects_wiki_revisions" ("id", "page_id", "title", "body")
VALUES ('wikirev-1', 'wiki-page-1', 'Legacy', 'WIKI-ONLY-MARKER-legacy-body');
INSERT INTO "projects_wiki_page_associations"
  ("id", "tenant_id", "project_id", "page_id", "target_type", "target_id")
VALUES ('assoc-1', 'ten-1', 'prj-1', 'wiki-page-1', 'issue', 'iss-1');
INSERT INTO "projects_wiki_plan_metadata" ("page_id", "kind", "status")
VALUES ('wiki-page-1', 'project', 'active');
INSERT INTO "projects_wiki_plan_supersessions"
  ("id", "tenant_id", "project_id", "successor_id", "predecessor_ids")
VALUES ('sup-1', 'ten-1', 'prj-1', 'wiki-page-1', ARRAY['wiki-page-0']);

INSERT INTO "projects_docs_pages"
  ("id", "tenant_id", "project_id", "key", "title", "mode", "audience",
   "published_revision_id", "plan_kind", "plan_status",
   "wiki_source_id", "wiki_current_revision_id", "created_at", "updated_at")
VALUES
  ('docs-imported-plan', 'ten-1', 'prj-1', 'imported-plan', 'Imported plan',
   'plan', 'developer', 'rev-imported-1', 'project', 'active',
   'wiki-page-9', 'wikirev-9', 1, 1),
  ('docs-imported-note', 'ten-1', 'prj-1', 'imported-note', 'Imported note',
   'overview', 'developer', 'rev-imported-note-1', NULL,
   NULL, 'wiki-page-8', 'wikirev-8', 1, 1),
  ('docs-native-plan', 'ten-1', 'prj-1', 'native-plan', 'Native plan',
   'plan', 'developer', 'rev-native-1', 'project', 'active',
   NULL, NULL, 1, 1);
INSERT INTO "projects_docs_revisions" ("id", "page_id", "wiki_source_ref", "created_at")
VALUES
  ('rev-imported-1', 'docs-imported-plan', 'wikirev-9', 1),
  ('rev-imported-note-1', 'docs-imported-note', 'wikirev-8', 1),
  ('rev-native-1', 'docs-native-plan', NULL, 1);
INSERT INTO "projects_docs_sections" ("id", "page_id")
VALUES ('sec-imported', 'docs-imported-plan'), ('sec-native', 'docs-native-plan');
INSERT INTO "projects_docs_aliases" ("id", "alias", "page_id")
VALUES
  ('alias-wiki-plan', 'wiki:wiki-page-9', 'docs-imported-plan'),
  ('alias-wiki-note', 'wiki:wiki-page-8', 'docs-imported-note'),
  ('alias-native', 'plan:alpha', 'docs-native-plan');
INSERT INTO "projects_docs_search_documents" ("id", "page_id", "title", "body")
VALUES
  ('search-imported', 'docs-imported-plan', 'Imported', 'imported body'),
  ('search-native', 'docs-native-plan', 'Native', 'native body');
INSERT INTO "projects_docs_page_links" ("id", "page_id", "target_type", "target_id", "wiki_source_id")
VALUES
  ('link-imported-out', 'docs-imported-plan', 'docs-page', 'docs-native-plan', 'assoc-9'),
  ('link-native-doomed', 'docs-native-plan', 'docs-page', 'docs-imported-plan', NULL),
  ('link-native-healthy', 'docs-native-plan', 'docs-page', 'docs-native-plan', NULL),
  ('link-native-issue', 'docs-native-plan', 'issue', 'iss-1', NULL);
INSERT INTO "projects_docs_navigation" ("id", "page_id")
VALUES ('nav-imported', 'docs-imported-plan'), ('nav-native', 'docs-native-plan');
INSERT INTO "projects_docs_publications" ("id", "page_id", "revision_id")
VALUES ('pub-imported', 'docs-imported-plan', 'rev-imported-1'),
       ('pub-native', 'docs-native-plan', 'rev-native-1');

INSERT INTO "projects_runs" ("id", "plan_page_id", "plan_revision_id")
VALUES
  ('run-native', 'docs-native-plan', 'rev-native-1'),
  ('run-imported', 'docs-imported-plan', 'rev-imported-1'),
  ('run-wiki', 'wiki-page-1', 'wikirev-1'),
  ('run-unpinned', NULL, NULL);
-- Faithful pre-M6 shape: the production plan-pin FK forces task pins to be
-- Wiki ids or NULL (Docs ids are unrepresentable here). The wiki-pinned task
-- is cleared by the migration's manual clear; the drop-time ON DELETE SET
-- NULL safety net stays present in the fixture to prove the Wiki table drop
-- ordering is safe under the existing FK.
INSERT INTO "projects_run_tasks" ("id", "plan_page_id")
VALUES ('task-wiki', 'wiki-page-1'), ('task-unpinned', NULL);
INSERT INTO "projects_run_plan_adoptions"
  ("id", "run_id", "sequence", "plan_page_id", "plan_revision_id", "relation")
VALUES
  ('adopt-native', 'run-native', 1, 'docs-native-plan', 'rev-native-1', 'initial'),
  ('adopt-imported', 'run-imported', 1, 'docs-imported-plan', 'rev-imported-1', 'initial'),
  ('adopt-wiki', 'run-wiki', 1, 'wiki-page-1', 'wikirev-1', 'initial');

INSERT INTO "projects_software_entities" ("id", "doc_page_id")
VALUES ('entity-imported', 'docs-imported-plan'), ('entity-native', 'docs-native-plan');
INSERT INTO "projects_software_entity_links"
  ("id", "entity_id", "subject_type", "subject_id", "relation")
VALUES
  ('entlink-wiki', 'entity-imported', 'wiki-page', 'wiki-page-1', 'documents'),
  ('entlink-run', 'entity-native', 'run', 'run-native', 'documents');

INSERT INTO "projects_client_grants" ("id", "allow_wiki") VALUES ('grant-1', true);
`)
}

// Shape of a database where the ORIGINAL M6 already ran: Wiki tables and
// compat columns are gone, all pins are zeroed, all adoptions are deleted,
// and the imported plan copy the original M6 preserved is now
// indistinguishable from a native plan (the honest, unrepairable limit).
async function buildPostOriginalM6Schema(db: Pool): Promise<void> {
  await db.query(`
CREATE TABLE "projects_docs_pages" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "mode" TEXT NOT NULL,
  "audience" TEXT NOT NULL,
  "parent_page_id" TEXT REFERENCES "projects_docs_pages"("id") ON DELETE SET NULL,
  "published_revision_id" TEXT,
  "plan_kind" TEXT,
  "plan_status" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL
);
CREATE TABLE "projects_docs_revisions" (
  "id" TEXT PRIMARY KEY,
  "page_id" TEXT NOT NULL REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE,
  "created_at" BIGINT NOT NULL
);
CREATE TABLE "projects_docs_aliases" (
  "id" TEXT PRIMARY KEY,
  "alias" TEXT NOT NULL,
  "page_id" TEXT NOT NULL REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE
);
CREATE TABLE "projects_docs_page_links" (
  "id" TEXT PRIMARY KEY,
  "page_id" TEXT NOT NULL REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE,
  "target_type" TEXT NOT NULL,
  "target_id" TEXT NOT NULL
);
CREATE TABLE "projects_runs" ("id" TEXT PRIMARY KEY, "plan_page_id" TEXT, "plan_revision_id" TEXT);
CREATE TABLE "projects_run_tasks" ("id" TEXT PRIMARY KEY, "plan_page_id" TEXT);
CREATE TABLE "projects_run_plan_adoptions" (
  "id" TEXT PRIMARY KEY,
  "run_id" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "plan_page_id" TEXT NOT NULL,
  "plan_revision_id" TEXT NOT NULL,
  "relation" TEXT NOT NULL
);
CREATE TABLE "projects_software_entities" ("id" TEXT PRIMARY KEY, "doc_page_id" TEXT);
CREATE TABLE "projects_software_entity_links" (
  "id" TEXT PRIMARY KEY,
  "entity_id" TEXT NOT NULL,
  "subject_type" TEXT NOT NULL,
  "subject_id" TEXT NOT NULL,
  "relation" TEXT NOT NULL
);
CREATE TABLE "projects_client_grants" ("id" TEXT PRIMARY KEY);

INSERT INTO "projects_docs_pages"
  ("id", "tenant_id", "project_id", "key", "title", "mode", "audience",
   "published_revision_id", "plan_kind", "plan_status", "created_at", "updated_at")
VALUES
  ('docs-preserved-import', 'ten-1', 'prj-1', 'preserved', 'Preserved import',
   'plan', 'developer', 'rev-preserved-1', 'project', 'active', 1, 1),
  ('docs-native-plan', 'ten-1', 'prj-1', 'native-plan', 'Native plan',
   'plan', 'developer', 'rev-native-1', 'project', 'active', 1, 1);
INSERT INTO "projects_docs_revisions" ("id", "page_id", "created_at")
VALUES ('rev-preserved-1', 'docs-preserved-import', 1), ('rev-native-1', 'docs-native-plan', 1);
INSERT INTO "projects_docs_aliases" ("id", "alias", "page_id")
VALUES ('alias-native', 'plan:alpha', 'docs-native-plan');
INSERT INTO "projects_docs_page_links" ("id", "page_id", "target_type", "target_id")
VALUES
  ('link-dangling', 'docs-native-plan', 'docs-page', 'docs-deleted-note'),
  ('link-healthy', 'docs-native-plan', 'docs-page', 'docs-native-plan');
INSERT INTO "projects_runs" ("id", "plan_page_id", "plan_revision_id")
VALUES ('run-a', NULL, NULL);
INSERT INTO "projects_run_tasks" ("id", "plan_page_id") VALUES ('task-a', NULL);
INSERT INTO "projects_software_entities" ("id", "doc_page_id")
VALUES ('entity-native', 'docs-native-plan');
INSERT INTO "projects_software_entity_links"
  ("id", "entity_id", "subject_type", "subject_id", "relation")
VALUES ('entlink-run', 'entity-native', 'run', 'run-a', 'documents');
INSERT INTO "projects_client_grants" ("id") VALUES ('grant-1');
`)
}

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'docs M6 wiki cutover',
  () => {
    let admin: Pool
    let db: Pool

    async function resetScratch(): Promise<void> {
      // Dropping needs every scratch connection gone first, so the working
      // pool is recycled around each reset.
      await db?.end()
      await admin.query(`DROP DATABASE IF EXISTS "${SCRATCH_DB}"`)
      await admin.query(`CREATE DATABASE "${SCRATCH_DB}"`)
      db = new Pool({ connectionString: scratchUrl() })
    }

    beforeAll(async () => {
      admin = new Pool({ connectionString: scratchUrl('postgres') })
      await resetScratch()
    }, 60_000)

    afterAll(async () => {
      await db?.end()
      await admin.query(`DROP DATABASE IF EXISTS "${SCRATCH_DB}"`)
      await admin.end()
    })

    it('discards every Wiki record and imported copy while native pins and history survive', async () => {
      await resetScratch()
      await buildPreM6Schema(db)
      await seedPreM6Fixture(db)

      await db.query(migrationSql('20261017170000_docs_m6_drop_wiki'))

      // Wiki originals and their derived rows are gone with the tables.
      for (const table of [
        'projects_wiki_pages',
        'projects_wiki_revisions',
        'projects_wiki_page_associations',
        'projects_wiki_plan_metadata',
        'projects_wiki_plan_supersessions',
      ])
        expect(await tableExists(db, table), table).toBe(false)

      // Every imported copy is purged, including the plan_kind one the
      // first M6 preserved. Only the native plan remains.
      const pages = await db.query(
        'SELECT "id" FROM "projects_docs_pages" ORDER BY "id"'
      )
      expect(pages.rows.map((r) => r.id)).toEqual(['docs-native-plan'])
      const revisions = await db.query(
        'SELECT "id" FROM "projects_docs_revisions"'
      )
      expect(revisions.rows.map((r) => r.id)).toEqual(['rev-native-1'])
      expect(
        await db.query('SELECT "id" FROM "projects_docs_sections"')
      ).toMatchObject({
        rows: [{ id: 'sec-native' }],
      })
      expect(
        await db.query('SELECT "alias" FROM "projects_docs_aliases"')
      ).toMatchObject({
        rows: [{ alias: 'plan:alpha' }],
      })
      expect(
        await db.query('SELECT "id" FROM "projects_docs_search_documents"')
      ).toMatchObject({ rows: [{ id: 'search-native' }] })
      const links = await db.query(
        'SELECT "id" FROM "projects_docs_page_links" ORDER BY "id"'
      )
      // Outbound links of deleted pages cascade away; the surviving page
      // keeps its healthy self link and its issue link, but loses the link
      // that named the discarded import.
      expect(links.rows.map((r) => r.id).sort()).toEqual([
        'link-native-healthy',
        'link-native-issue',
      ])
      expect(
        await db.query('SELECT "id" FROM "projects_docs_navigation"')
      ).toMatchObject({
        rows: [{ id: 'nav-native' }],
      })
      expect(
        await db.query('SELECT "id" FROM "projects_docs_publications"')
      ).toMatchObject({
        rows: [{ id: 'pub-native' }],
      })

      // Run pins: per-column clearing only where the target was discarded.
      const runs = await db.query(
        'SELECT "id", "plan_page_id", "plan_revision_id" FROM "projects_runs" ORDER BY "id"'
      )
      expect(runs.rows).toMatchObject([
        { id: 'run-imported', plan_page_id: null, plan_revision_id: null },
        {
          id: 'run-native',
          plan_page_id: 'docs-native-plan',
          plan_revision_id: 'rev-native-1',
        },
        { id: 'run-unpinned', plan_page_id: null, plan_revision_id: null },
        { id: 'run-wiki', plan_page_id: null, plan_revision_id: null },
      ])
      const tasks = await db.query(
        'SELECT "id", "plan_page_id" FROM "projects_run_tasks" ORDER BY "id"'
      )
      expect(tasks.rows).toMatchObject([
        { id: 'task-unpinned', plan_page_id: null },
        { id: 'task-wiki', plan_page_id: null },
      ])

      // Only the adoption of the surviving native pin remains.
      const adoptions = await db.query(
        'SELECT "id" FROM "projects_run_plan_adoptions"'
      )
      expect(adoptions.rows).toEqual([{ id: 'adopt-native' }])

      // Entity pointers at discarded pages are nulled; native ones stay.
      // Wiki-subject links die with their subjects; run links stay.
      const entities = await db.query(
        'SELECT "id", "doc_page_id" FROM "projects_software_entities" ORDER BY "id"'
      )
      expect(entities.rows).toMatchObject([
        { id: 'entity-imported', doc_page_id: null },
        { id: 'entity-native', doc_page_id: 'docs-native-plan' },
      ])
      expect(
        await db.query('SELECT "id" FROM "projects_software_entity_links"')
      ).toMatchObject({ rows: [{ id: 'entlink-run' }] })

      // Compat columns and the portal Wiki flag are removed.
      for (const [table, column] of [
        ['projects_docs_pages', 'wiki_issue_id'],
        ['projects_docs_pages', 'wiki_run_id'],
        ['projects_docs_pages', 'wiki_source_id'],
        ['projects_docs_pages', 'wiki_current_revision_id'],
        ['projects_docs_revisions', 'wiki_source_ref'],
        ['projects_docs_page_links', 'wiki_source_id'],
        ['projects_client_grants', 'allow_wiki'],
      ] as const)
        expect(
          await columnExists(db, table, column),
          `${table}.${column}`
        ).toBe(false)

      // No transfer: Wiki-only marker text appears in no surviving Docs row.
      const leaked = await db.query(
        `SELECT 'pages' AS t FROM "projects_docs_pages" WHERE "title" LIKE '%WIKI-ONLY-MARKER%'
           UNION ALL SELECT 'revisions' FROM "projects_docs_revisions" WHERE "id" LIKE '%WIKI-ONLY-MARKER%'`
      )
      expect(leaked.rows).toEqual([])
      const wikiBody = await db.query(
        `SELECT 1 FROM "projects_docs_search_documents" WHERE "body" LIKE '%WIKI-ONLY-MARKER%'`
      )
      expect(wikiBody.rows).toEqual([])
    }, 60_000)

    it('repair migration converges original-M6 databases without touching survivors', async () => {
      await resetScratch()
      await buildPostOriginalM6Schema(db)

      await db.query(migrationSql('20261017173000_docs_m6b_wiki_purge_repair'))

      // Converged schema: no Wiki tables or compat columns under either lineage.
      for (const table of [
        'projects_wiki_pages',
        'projects_wiki_revisions',
        'projects_wiki_page_associations',
        'projects_wiki_plan_metadata',
        'projects_wiki_plan_supersessions',
      ])
        expect(await tableExists(db, table), table).toBe(false)
      for (const [table, column] of [
        ['projects_docs_pages', 'wiki_source_id'],
        ['projects_docs_revisions', 'wiki_source_ref'],
        ['projects_docs_page_links', 'wiki_source_id'],
        ['projects_client_grants', 'allow_wiki'],
      ] as const)
        expect(
          await columnExists(db, table, column),
          `${table}.${column}`
        ).toBe(false)

      // The dangling docs-page link left by the original M6 is removed;
      // the healthy link survives.
      const links = await db.query(
        'SELECT "id" FROM "projects_docs_page_links"'
      )
      expect(links.rows).toEqual([{ id: 'link-healthy' }])

      // Repair never fabricates: zeroed pins stay zeroed (re-pin through
      // the product), and no adoptions are invented.
      expect(await db.query('SELECT * FROM "projects_runs"')).toMatchObject({
        rows: [{ id: 'run-a', plan_page_id: null, plan_revision_id: null }],
      })
      expect(
        await db.query('SELECT * FROM "projects_run_plan_adoptions"')
      ).toMatchObject({
        rows: [],
      })

      // Honest limit, pinned: the imported copy the original M6 preserved
      // is unidentifiable now and remains untouched by the repair.
      const pages = await db.query(
        'SELECT "id" FROM "projects_docs_pages" ORDER BY "id"'
      )
      expect(pages.rows.map((r) => r.id)).toEqual([
        'docs-native-plan',
        'docs-preserved-import',
      ])
    }, 60_000)
  },
  120_000
)
