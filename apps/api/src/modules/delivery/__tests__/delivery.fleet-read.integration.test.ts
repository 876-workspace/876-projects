import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../../db/index.js'
import { withDatabaseQueryCount } from '../../../db/query-count.js'
import {
  createSessionTreeFixture,
  deleteSessionTreeFixture,
  type SessionTreeFixture,
} from '../../agent-sessions/__tests__/session-tree.fixture.js'
import {
  createFleetFixture,
  deleteFleetLocks,
} from '../__fixtures__/fleet.fixture.js'
import { listAccounts } from '../delivery.accounts-repository.js'
import { readFleet } from '../delivery.fleet-repository.js'
import { list as listLocks } from '../delivery.locks-repository.js'
import {
  ACTIVE_BINDING_STATUSES,
  listLimitSnapshots,
  listMachines,
} from '../delivery.machine-repository.js'
import { fleetAccounts, fleetStatus } from '../delivery.machine-service.js'
import { listRouteHealth } from '../delivery.repository.js'
import {
  readAccountTrends,
  TREND_MAX_POINTS,
  TREND_WINDOW_SECONDS,
} from '../delivery.usage-history.js'

type Fleet = SessionTreeFixture & {
  machineIds: string[]
  accountRefs: string[]
}

// Needs a throwaway database with every migration applied.
describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'fleet read in a fixed number of statements',
  () => {
    const now = Math.floor(Date.now() / 1000)
    let small: Fleet
    let large: Fleet

    const create = async (
      tenant: string,
      sizes: { executions: number; machines: number; readings: number }
    ): Promise<Fleet> => {
      const tree = await createSessionTreeFixture({
        tenant,
        now,
        size: sizes.executions,
      })
      const fleet = await createFleetFixture({
        tenantId: tree.tenantId,
        now,
        executionIds: tree.executionIds,
        machines: sizes.machines,
        accounts: 8,
        readings: sizes.readings,
      })
      return { ...tree, ...fleet }
    }

    beforeAll(async () => {
      small = await create('f0', { executions: 30, machines: 9, readings: 60 })
      large = await create('f1', {
        executions: 300,
        machines: 36,
        readings: 1_000,
      })
      await prisma.$executeRaw`ANALYZE`
    }, 120_000)

    afterAll(async () => {
      for (const { tenantId } of [small, large]) {
        await deleteFleetLocks(tenantId)
        await deleteSessionTreeFixture(tenantId)
      }
      await disconnectDb()
    }, 60_000)

    it('reads the rows that the separate reads return', async () => {
      const { tenantId } = small
      const fleet = await readFleet(tenantId, now)
      const routes = await listRouteHealth(tenantId, {
        active: true,
        nowSeconds: BigInt(now),
      })
      const bindings = await prisma.executionRuntimeBinding.findMany({
        where: {
          tenantId,
          machineId: { not: null },
          runtimeStatus: { in: ACTIVE_BINDING_STATUSES },
        },
        select: {
          executionId: true,
          machineId: true,
          provider: true,
          authority: true,
          harness: true,
          model: true,
          account: true,
          pid: true,
          threadRef: true,
          runRef: true,
          runtimeStatus: true,
          heartbeatAt: true,
          runtimeUpdatedAt: true,
          execution: {
            select: {
              runId: true,
              startedAt: true,
              createdAt: true,
              finishedAt: true,
              sessionTitle: true,
              sessionActivityTitle: true,
            },
          },
        },
      })
      const byExecution = (a: { executionId: string }, b: typeof a) =>
        a.executionId.localeCompare(b.executionId)

      expect(fleet.machines).toEqual(await listMachines(tenantId))
      expect(fleet.limits).toEqual(await listLimitSnapshots(tenantId))
      expect(fleet.accounts).toEqual(await listAccounts(tenantId))
      expect(fleet.locks).toEqual(await listLocks(tenantId))
      expect(fleet.routes).toEqual(
        routes.filter((route) => route.status === 'suspended')
      )
      expect(fleet.bindings.toSorted(byExecution)).toEqual(
        bindings.toSorted(byExecution)
      )
      for (const rows of Object.values(fleet))
        expect(rows.length).toBeGreaterThan(0)
    })

    it('keeps the newest points of each usage window', async () => {
      const { tenantId, accountRefs } = large
      const trends = await readAccountTrends(tenantId, accountRefs, now)
      const accountRef = accountRefs[1]!
      const history = trends.get(accountRef)!.history
      expect(history).toHaveLength(3)
      for (const series of history) {
        const rows = await prisma.agentLimitReading.findMany({
          where: {
            tenantId,
            accountRef,
            windowKind: series.windowKind,
            cleared: false,
            observedAt: { gte: BigInt(now - TREND_WINDOW_SECONDS) },
          },
          orderBy: { observedAt: 'asc' },
        })
        expect(rows.length).toBeGreaterThan(TREND_MAX_POINTS)
        expect(series.points).toEqual(
          rows
            .slice(-TREND_MAX_POINTS)
            .map((row) => [
              Number(row.observedAt),
              row.usedPercent === null ? null : Number(row.usedPercent),
            ])
        )
      }
    })

    it('shows the accounts that the accounts read shows', async () => {
      const viewer = { userId: 'usr_alice' }
      const fleet = await fleetStatus(
        small.organizationId,
        undefined,
        now,
        viewer
      )
      const accounts = await fleetAccounts(small.organizationId, viewer, {
        now,
      })
      expect(accounts.data!.length).toBeGreaterThan(0)
      expect(fleet.data?.accounts).toEqual(accounts.data)
    })

    it('takes five statements whatever the fleet holds', async () => {
      for (const fleet of [small, large])
        await withDatabaseQueryCount(async (count) => {
          const started = performance.now()
          const read = await fleetStatus(fleet.organizationId, undefined, now)
          expect(performance.now() - started).toBeLessThan(3_000)
          expect(read.error).toBeNull()
          expect(read.data!.machines.length).toBeGreaterThan(3)
          expect(count.queries).toBe(5)
        })
    })
  }
)
