import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const MIGRATIONS = join(import.meta.dirname, '../../../../prisma/migrations')
const RELEASE_MIGRATION = '20261115170000_release_units_and_deployments'
const adminUrl = new URL(process.env.PROJECTS_DATABASE_URL ?? '')
adminUrl.pathname = '/postgres'
const scratchName = `projects_release_migration_${process.pid}`

let admin: Client
let db: Client

function migrationSql(name: string) {
  return readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8')
}

describe.skipIf(!process.env.PROJECTS_RELEASES_DB_TESTS)(
  'release units migration data step',
  () => {
    beforeAll(async () => {
      admin = new Client({ connectionString: adminUrl.toString() })
      await admin.connect()
      await admin.query(`DROP DATABASE IF EXISTS ${scratchName}`)
      await admin.query(`CREATE DATABASE ${scratchName}`)
      const url = new URL(adminUrl)
      url.pathname = `/${scratchName}`
      db = new Client({ connectionString: url.toString() })
      await db.connect()

      const names = readdirSync(MIGRATIONS)
        .filter((name) => /^\d/.test(name) && name < RELEASE_MIGRATION)
        .sort()
      for (const name of names) await db.query(migrationSql(name))

      await db.query(`
        INSERT INTO projects_tenants (id, organization_id, created_at, updated_at) VALUES ('t1', 'o1', 1, 1);
        INSERT INTO projects_projects (id, tenant_id, name, key, slug, created_at, updated_at) VALUES
          ('p1', 't1', 'Invoice', 'INV', 'invoice', 1, 1),
          ('p2', 't1', 'No releases', 'NOR', 'no-releases', 1, 1),
          ('p3', 't1', 'Billing', 'BIL', 'billing', 1, 1);
        INSERT INTO projects_software_entities (id, tenant_id, project_id, key, name, kind, created_at, updated_at)
          VALUES ('e_existing', 't1', 'p3', 'billing', 'Existing', 'application', 1, 1);
        INSERT INTO projects_releases (id, tenant_id, project_id, name, status, released_at, created_at, updated_at) VALUES
          ('r1', 't1', 'p1', 'v0.2.0', 'released', 50, 1, 1),
          ('r2', 't1', 'p1', 'Spring', 'planned', NULL, 2, 2),
          ('r3', 't1', 'p1', '0.2.0', 'archived', NULL, 3, 3),
          ('r4', 't1', 'p1', '0.0.1', 'planned', NULL, 4, 4),
          ('r5', 't1', 'p3', 'Alpha', 'planned', NULL, 1, 1),
          ('r6', 't1', 'p3', '1.4.0', 'released', 9, 2, 2);
      `)
      await db.query(migrationSql(RELEASE_MIGRATION))
    })

    afterAll(async () => {
      await db?.end()
      await admin?.query(`DROP DATABASE IF EXISTS ${scratchName}`)
      await admin?.end()
    })

    async function releases() {
      const { rows } = await db.query(
        `SELECT id, name, version, status, published_at, release_unit_id FROM projects_releases ORDER BY id`
      )
      return new Map(rows.map((row) => [row.id, row]))
    }

    it('creates one unit per Project that has Releases, tagged by the Project slug', async () => {
      const { rows } = await db.query(
        `SELECT project_id, tag_prefix, distribution, release_policy FROM projects_release_units ORDER BY project_id`
      )
      expect(rows).toEqual([
        { project_id: 'p1', tag_prefix: 'invoice', distribution: 'none', release_policy: 'manual' },
        { project_id: 'p3', tag_prefix: 'billing', distribution: 'none', release_policy: 'manual' },
      ])
    })

    it('creates a generated application entity per unit without clashing with an existing key', async () => {
      const { rows } = await db.query(
        `SELECT e.key, e.name, e.kind, e.origin, e.project_id
           FROM projects_release_units u JOIN projects_software_entities e ON e.id = u.software_entity_id
          ORDER BY e.project_id`
      )
      expect(rows).toEqual([
        { key: 'invoice', name: 'Invoice', kind: 'application', origin: 'generated', project_id: 'p1' },
        { key: 'billing-release', name: 'Billing', kind: 'application', origin: 'generated', project_id: 'p3' },
      ])
    })

    it('maps statuses', async () => {
      const rows = await releases()
      expect(rows.get('r1')?.status).toBe('released')
      expect(rows.get('r2')?.status).toBe('draft')
      expect(rows.get('r3')?.status).toBe('withdrawn')
      expect(rows.get('r4')?.status).toBe('draft')
    })

    it('keeps a name that parses as 0.x.y (after a leading v) and numbers the rest 0.0.<n>', async () => {
      const rows = await releases()
      expect(rows.get('r1')?.version).toBe('0.2.0')
      expect(rows.get('r4')?.version).toBe('0.0.1')
      // "Spring" is the first unparsed Release, numbered above the parsed 0.0.x versions.
      expect(rows.get('r2')?.version).toBe('0.0.2')
      // "0.2.0" duplicates r1's version and falls back to the next number.
      expect(rows.get('r3')?.version).toBe('0.0.3')
      expect(rows.get('r5')?.version).toBe('0.0.1')
      // 1.x names are not v0 and are renumbered.
      expect(rows.get('r6')?.version).toBe('0.0.2')
      for (const row of rows.values())
        expect(row.version).toMatch(/^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
    })

    it('keeps names, stamps publishedAt for released rows and attaches every Release to its unit', async () => {
      const rows = await releases()
      expect(rows.get('r2')?.name).toBe('Spring')
      expect(rows.get('r1')?.published_at).toBe('50')
      expect(rows.get('r2')?.published_at).toBeNull()
      const { rows: orphans } = await db.query(
        `SELECT count(*)::int AS n FROM projects_releases r
          LEFT JOIN projects_release_units u ON u.id = r.release_unit_id AND u.project_id = r.project_id
          WHERE u.id IS NULL`
      )
      expect(orphans[0].n).toBe(0)
    })
  }
)
