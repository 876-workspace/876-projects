import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { describe, expect, it } from 'vitest'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'business rule kind SQL',
  () => {
    it('updates only business rules and is idempotent on temporary rows', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        await client.query('BEGIN')
        await client.query(
          "CREATE TEMP TABLE projects_software_entities (kind text, profile text); INSERT INTO projects_software_entities VALUES ('module', 'business-rule'), ('module', 'generic')"
        )
        const sql = await readFile(
          new URL(
            '../../../../prisma/migrations/20261113000000_business_rule_kind/migration.sql',
            import.meta.url
          ),
          'utf8'
        )
        const first = await client.query(sql)
        const second = await client.query(sql)
        const rows = await client.query(
          'SELECT kind, profile FROM projects_software_entities ORDER BY profile'
        )
        expect(first.rowCount).toBe(1)
        expect(second.rowCount).toBe(0)
        expect(rows.rows).toEqual([
          { kind: 'business-rule', profile: 'business-rule' },
          { kind: 'module', profile: 'generic' },
        ])
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })
  }
)

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'populated Progressive Docs migration',
  () => {
    it('upgrades legacy pages, revisions, generated sources and repository bindings without data loss', async () => {
      const target = new URL(process.env.PROJECTS_DATABASE_URL!)
      if (
        target.hostname !== '127.0.0.1' ||
        target.port !== '55438' ||
        target.pathname !== '/docs_test'
      )
        throw new Error(
          'Migration fixture requires the guarded local Docs database.'
        )
      const name = `docs_upgrade_${randomUUID().replaceAll('-', '')}`
      const admin = new Client({ connectionString: target.toString() })
      await admin.connect()
      await admin.query(`CREATE DATABASE "${name}"`)
      const fixtureUrl = new URL(target)
      fixtureUrl.pathname = `/${name}`
      const fixture = new Client({ connectionString: fixtureUrl.toString() })
      try {
        await fixture.connect()
        const root = new URL('../../../../prisma/migrations/', import.meta.url)
        const migrations = (await readdir(root, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
          .sort()
        const apply = async (migration: string) =>
          fixture.query(
            await readFile(new URL(`${migration}/migration.sql`, root), 'utf8')
          )
        for (const migration of migrations.filter(
          (name) => name < '20261022010000'
        ))
          await apply(migration)
        await fixture.query(`
        INSERT INTO projects_tenants(id,organization_id,created_at,updated_at) VALUES('tenant','migration-org',1,1);
        INSERT INTO projects_projects(id,tenant_id,key,slug,name,created_at,updated_at) VALUES('project','tenant','MIG','migration-project','Migration fixture',1,1);
        INSERT INTO projects_repositories(id,tenant_id,name,created_at,updated_at) VALUES('repository','tenant','Legacy repository',1,1);
        INSERT INTO projects_project_repositories(id,tenant_id,project_id,repository_id,created_at,updated_at) VALUES('link','tenant','project','repository',1,1);
        INSERT INTO projects_software_entities(id,tenant_id,project_id,key,name,kind,doc_depth,created_at,updated_at) VALUES('entity','tenant','project','billing','Billing','feature','documented',1,1);
        INSERT INTO projects_software_bindings(id,tenant_id,repository_id,kind,locator,identity_key,created_at) VALUES('binding','tenant','repository','path','src/rules.ts','legacy-binding',1);
        INSERT INTO projects_software_binding_links(id,tenant_id,project_id,binding_id,owner_type,owner_id,role,created_at,updated_at) VALUES('binding-link','tenant','project','binding','software-entity','entity','implementation',1,1);
        INSERT INTO projects_docs_pages(id,tenant_id,project_id,key,title,mode,audience,entity_id,created_at,updated_at) VALUES('page','tenant','project','billing','Billing','explanation','developer','entity',1,1);
        INSERT INTO projects_docs_sections(id,tenant_id,project_id,page_id,key,title,"order",owner,body_markdown,version,created_at,updated_at) VALUES('authored','tenant','project','page','purpose','Purpose',0,'authored','Billing applies the configured invoice rules.',1,1,1),('generated','tenant','project','page','reference','Reference',1,'generated-openapi','Legacy HTTP reference',1,1,1);
        INSERT INTO projects_docs_generated_sources(id,tenant_id,project_id,section_id,generator,generator_version,snapshot_json,source_fingerprint,renderer_key) VALUES('source','tenant','project','generated','openapi','2','{"title":"Legacy API","operations":[]}'::jsonb,'legacy-fingerprint','openapi');
        INSERT INTO projects_docs_revisions(id,tenant_id,project_id,page_id,state,merge_revision,drafted_by_kind,created_at,published_at) VALUES('revision','tenant','project','page','published','legacy-sha','user',1,1);
        UPDATE projects_docs_pages SET published_revision_id='revision' WHERE id='page';
        INSERT INTO projects_docs_revision_sections(id,revision_id,section_id,key,title,"order",owner,body_markdown,version) VALUES('snapshot','revision','authored','purpose','Purpose',0,'authored','Billing applies the configured invoice rules.',1);
      `)
        for (const migration of migrations.filter(
          (name) => name >= '20261022010000' && name < '20261022120000'
        ))
          await apply(migration)
        // Simulate a false label produced by the reviewed head. Its content and
        // merge history remain intact while the unsupported assertion is cleared.
        await fixture.query(
          "UPDATE projects_docs_revisions SET publication_boundary='run-completion' WHERE id='revision'"
        )
        for (const migration of migrations.filter(
          (name) => name >= '20261022120000'
        ))
          await apply(migration)
        const row = (
          await fixture.query(
            "SELECT publication_boundary,publication_evidence,merge_revision FROM projects_docs_revisions WHERE id='revision'"
          )
        ).rows[0]
        expect(row).toEqual({
          publication_boundary: null,
          publication_evidence: null,
          merge_revision: 'legacy-sha',
        })
        expect(
          (
            await fixture.query(
              "SELECT body_markdown,version FROM projects_docs_sections WHERE id='authored'"
            )
          ).rows[0]
        ).toEqual({
          body_markdown: 'Billing applies the configured invoice rules.',
          version: 1,
        })
        expect(
          (
            await fixture.query(
              "SELECT snapshot_json FROM projects_docs_generated_sources WHERE id='source'"
            )
          ).rows[0].snapshot_json
        ).toEqual({ title: 'Legacy API', operations: [] })
        for (const table of [
          'projects_docs_pages',
          'projects_docs_revisions',
          'projects_docs_revision_sections',
          'projects_software_entities',
          'projects_project_repositories',
          'projects_software_binding_links',
        ])
          expect(
            Number(
              (await fixture.query(`SELECT count(*) FROM ${table}`)).rows[0]
                .count
            )
          ).toBe(1)
        expect(
          Number(
            (await fixture.query('SELECT count(*) FROM projects_docs_sections'))
              .rows[0].count
          )
        ).toBe(2)
        await expect(
          fixture.query(
            "UPDATE projects_docs_revisions SET publication_boundary='local-commit', publication_revision=NULL WHERE id='revision'"
          )
        ).rejects.toThrow()
        await fixture.query(
          "UPDATE projects_docs_revisions SET publication_boundary='workspace-observation' WHERE id='revision'"
        )
      } finally {
        await fixture.end()
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`)
        await admin.end()
      }
    }, 120000)
  }
)
