import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'module identity migration',
  () => {
    let client: Client
    beforeEach(async () => {
      const connectionString = process.env.PROJECTS_DATABASE_URL ?? ''
      const target = new URL(connectionString)
      if (
        target.hostname !== '127.0.0.1' ||
        target.port !== '55438' ||
        target.pathname !== '/delivery_test'
      )
        throw new Error(
          'Module migration tests require the isolated delivery_test profile'
        )
      client = new Client({ connectionString })
      await client.connect()
      await client.query(`CREATE TEMPORARY TABLE projects_organization_modules (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, module TEXT NOT NULL,
      is_enabled BOOLEAN NOT NULL, UNIQUE (tenant_id, module)
    )`)
    })
    afterEach(async () => {
      await client?.end()
    })

    const migration = () =>
      readFile(
        new URL(
          '../../../../prisma/migrations/20261014141500_module_state_audit/migration.sql',
          import.meta.url
        ),
        'utf8'
      )

    it('preserves tenant disables, merges identical overrides and removes enabled defaults', async () => {
      await client.query(`INSERT INTO projects_organization_modules VALUES
      ('old-a', 'tenant-a', 'software', false),
      ('old-b', 'tenant-b', 'software', true),
      ('old-c', 'tenant-c', 'software', false),
      ('canonical-c', 'tenant-c', 'documentation', false)`)
      await client.query(await migration())
      const result = await client.query(
        'SELECT id, tenant_id, module, is_enabled, updated_by FROM projects_organization_modules ORDER BY tenant_id'
      )
      expect(result.rows).toEqual([
        {
          id: 'old-a',
          tenant_id: 'tenant-a',
          module: 'documentation',
          is_enabled: false,
          updated_by: null,
        },
        {
          id: 'canonical-c',
          tenant_id: 'tenant-c',
          module: 'documentation',
          is_enabled: false,
          updated_by: null,
        },
      ])
    })

    it('rolls back the schema and data when explicit overrides conflict', async () => {
      await client.query(`INSERT INTO projects_organization_modules VALUES
      ('old', 'tenant-a', 'software', false), ('canonical', 'tenant-a', 'documentation', true)`)
      await expect(client.query(await migration())).rejects.toThrow(
        'Conflicting software and documentation module overrides'
      )
      await client.query('ROLLBACK')
      const result = await client.query(
        'SELECT * FROM projects_organization_modules ORDER BY id'
      )
      expect(result.rows).toEqual([
        {
          id: 'canonical',
          tenant_id: 'tenant-a',
          module: 'documentation',
          is_enabled: true,
        },
        {
          id: 'old',
          tenant_id: 'tenant-a',
          module: 'software',
          is_enabled: false,
        },
      ])
    })
  }
)
