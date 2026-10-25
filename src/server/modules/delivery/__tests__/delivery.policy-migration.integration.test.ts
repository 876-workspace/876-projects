import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { describe, expect, it } from 'vitest'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'tracking policy SQL migration',
  () => {
    it('preserves a v1 row and gives future rows v2 defaults', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        await client.query('BEGIN')
        // Temporary tables shadow the real tables; the actual migration SQL
        // runs against a v1-shaped fixture without changing application data.
        await client.query(`
        CREATE TEMP TABLE projects_project_development_policies (
          id TEXT PRIMARY KEY, tracking_mode TEXT DEFAULT 'light',
          report_policy TEXT DEFAULT 'delegated-only',
          docs_impact_policy TEXT DEFAULT 'ask-on-change'
        );
        CREATE TEMP TABLE projects_implementation_runs (id TEXT PRIMARY KEY);
        CREATE TEMP TABLE projects_software_entity_links (id TEXT PRIMARY KEY);
        INSERT INTO projects_project_development_policies (id) VALUES ('legacy');
      `)
        for (const name of [
          '20261012000000_tracking_v2_policy',
          '20261012000001_tracking_v2_corrections',
        ]) {
          const sql = await readFile(
            new URL(
              `../../../../../prisma/migrations/${name}/migration.sql`,
              import.meta.url
            ),
            'utf8'
          )
          await client.query(sql)
        }
        await client.query(
          "INSERT INTO projects_project_development_policies (id) VALUES ('new')"
        )
        const { rows } = await client.query(
          'SELECT * FROM projects_project_development_policies ORDER BY id'
        )
        expect(rows).toEqual([
          {
            id: 'legacy',
            tracking_mode: 'light',
            report_policy: 'delegated-only',
            docs_impact_policy: 'ask-on-change',
            policy_version: 1,
            reconciliation_policy: 'recommended',
            development_link_policy: 'when-known',
          },
          {
            id: 'new',
            tracking_mode: 'standard',
            report_policy: 'all-executions',
            docs_impact_policy: 'required',
            policy_version: 2,
            reconciliation_policy: 'required',
            development_link_policy: 'when-known',
          },
        ])
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })
  }
)
