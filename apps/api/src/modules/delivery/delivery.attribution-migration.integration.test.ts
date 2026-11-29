import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../db/index.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'repository change execution migration and index',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const repositoryId = `repo_${suffix}`
    const runId = `imprun_${suffix}`
    const executionId = `agex_${suffix}`
    const at = BigInt(Math.floor(Date.now() / 1000))

    beforeAll(async () => {
      // Apply migration SQL if column does not yet exist
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        const colCheck = await client.query(
          `SELECT column_name FROM information_schema.columns 
           WHERE table_name = 'projects_repository_changes' AND column_name = 'execution_id'`
        )
        if (colCheck.rowCount === 0) {
          const sql = await readFile(
            new URL(
              '../../../prisma/migrations/20261109150000_repository_change_execution/migration.sql',
              import.meta.url
            ),
            'utf8'
          )
          await client.query(sql)
        }
      } finally {
        await client.end()
      }

      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      await prisma.repository.create({
        data: {
          id: repositoryId,
          tenantId,
          name: `repo-${suffix}`,
          url: 'https://github.com/Org/Repo.git',
          createdAt: at,
          updatedAt: at,
        },
      })
    })

    afterAll(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('verifies column execution_id exists in projects_repository_changes', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        const { rows } = await client.query(
          `SELECT column_name, data_type, is_nullable
           FROM information_schema.columns
           WHERE table_name = 'projects_repository_changes' AND column_name = 'execution_id'`
        )
        expect(rows).toHaveLength(1)
        expect(rows[0].column_name).toBe('execution_id')
        expect(rows[0].data_type).toBe('text')
        expect(rows[0].is_nullable).toBe('YES')
      } finally {
        await client.end()
      }
    })

    it('verifies index projects_repository_changes_tenant_id_execution_id_idx exists', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        const { rows } = await client.query(
          `SELECT indexname, indexdef
           FROM pg_indexes
           WHERE tablename = 'projects_repository_changes'
             AND indexname = 'projects_repository_changes_tenant_id_execution_id_idx'`
        )
        expect(rows).toHaveLength(1)
        expect(rows[0].indexname).toBe(
          'projects_repository_changes_tenant_id_execution_id_idx'
        )
        expect(rows[0].indexdef).toContain('tenant_id')
        expect(rows[0].indexdef).toContain('execution_id')
      } finally {
        await client.end()
      }
    })

    it('writes and queries repository change with executionId using index', async () => {
      const changeId = `repchg_${suffix}`
      const created = await prisma.repositoryChange.create({
        data: {
          id: changeId,
          tenantId,
          repositoryId,
          source: 'execution-diff',
          runId,
          executionId,
          sourceRef: `execution-diff:${executionId}`,
          observedAt: at,
          truncated: false,
        },
      })
      expect(created.executionId).toBe(executionId)

      // Query using tenantId and executionId (covered by the index)
      const found = await prisma.repositoryChange.findMany({
        where: { tenantId, executionId },
      })
      expect(found).toHaveLength(1)
      expect(found[0].id).toBe(changeId)
      expect(found[0].executionId).toBe(executionId)
    })
  }
)
