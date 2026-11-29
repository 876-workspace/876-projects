import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../db/index.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'usage ledger migration and unique keys',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const at = BigInt(Math.floor(Date.now() / 1000))

    beforeAll(async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        const check = await client.query(
          `SELECT 1 FROM information_schema.tables WHERE table_name = 'projects_usage_observations'`
        )
        if (check.rowCount === 0) {
          const sql = await readFile(
            new URL(
              '../../../prisma/migrations/20261109170000_usage_ledger/migration.sql',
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
        data: {
          id: tenantId,
          organizationId: `org_${suffix}`,
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.machine.create({
        data: { id: 'h', tenantId, label: 'h', createdAt: at, updatedAt: at },
      })
    })

    afterAll(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
      await disconnectDb()
    })

    const observation = (id: string) => ({
      id,
      tenantId,
      executionId: 'agex_1',
      source: 'live-event',
      sourceEventId: 'e1',
      quality: 'reported',
      observedAt: at,
      createdAt: at,
    })

    it('creates the execution and project/time indexes', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        const { rows } = await client.query(
          `SELECT indexname FROM pg_indexes WHERE tablename = 'projects_usage_observations'`
        )
        const names = rows.map((r) => r.indexname)
        expect(names).toContain(
          'projects_usage_observations_tenant_id_execution_id_idx'
        )
        expect(names).toContain(
          'projects_usage_observations_tenant_id_project_id_observed_a_idx'
        )
      } finally {
        await client.end()
      }
    })

    it('ignores a duplicate source event', async () => {
      const first = await prisma.usageObservation.createMany({
        data: [observation(`usgobs_${suffix}a`)],
        skipDuplicates: true,
      })
      const second = await prisma.usageObservation.createMany({
        data: [observation(`usgobs_${suffix}b`)],
        skipDuplicates: true,
      })
      expect(first.count).toBe(1)
      expect(second.count).toBe(0)
    })

    it('treats a null model scope as one key', async () => {
      const row = (id: string) => ({
        id,
        tenantId,
        observedOnMachineId: 'h',
        harnessKey: 'claude-code',
        accountRef: 'a'.repeat(64),
        bucket: 'claude',
        windowKind: 'weekly',
        scopeModel: null,
        usedPercent: 1,
        observedAt: at,
      })
      await prisma.agentLimitSnapshot.create({
        data: row(`lmtsnap_${suffix}a`),
      })
      await expect(
        prisma.agentLimitSnapshot.create({ data: row(`lmtsnap_${suffix}b`) })
      ).rejects.toMatchObject({ code: 'P2002' })
    })
  }
)
