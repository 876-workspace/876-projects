import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../db/index.js'
import { listAccounts } from './delivery.accounts-service.js'
import { fleetStatus } from './delivery.machine-service.js'
import {
  acquireCollectionLeases,
  pruneUsageHistory,
} from './delivery.usage-history.js'
import { recordLimitSnapshots, usageSummary } from './delivery.usage.js'

// Needs a database with the fleet ownership migration applied.
describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'machine ownership, collection lease and usage history',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const at = BigInt(Math.floor(Date.now() / 1000))
    const alice = { userId: 'usr_alice' }
    const bob = { userId: 'usr_bob' }
    const refA = 'a'.repeat(64)
    const refB = 'b'.repeat(64)
    const refShared = 'c'.repeat(64)

    beforeAll(async () => {
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      const machine = (
        id: string,
        ownerUserId: string | null,
        visibility = 'private'
      ) =>
        prisma.machine.create({
          data: {
            id,
            tenantId,
            label: id,
            ownerUserId,
            visibility,
            createdAt: at,
            updatedAt: at,
          },
        })
      await machine('m-alice', 'usr_alice')
      await machine('m-bob', 'usr_bob')
      await machine('m-shared', 'usr_alice', 'organization')
      const account = (
        accountRef: string,
        ownerUserId: string,
        visibility = 'private'
      ) =>
        prisma.account.create({
          data: {
            id: `acct_${accountRef.slice(0, 4)}_${suffix}`,
            tenantId,
            accountRef,
            ownerUserId,
            visibility,
            providerKey: 'anthropic',
            label: `label-${accountRef[0]}`,
            kind: 'subscription',
            createdAt: at,
            updatedAt: at,
          },
        })
      await account(refA, 'usr_alice')
      await account(refB, 'usr_bob')
      await account(refShared, 'usr_alice', 'organization')
      for (const accountRef of [refA, refB, refShared])
        await recordLimitSnapshots(organizationId, {
          snapshots: [
            {
              observedOnMachineId: 'm-alice',
              harnessKey: 'claude',
              accountRef,
              bucket: 'claude',
              windowKind: 'weekly',
              windowMinutes: 10080,
              state: 'available',
              provenance: 'reported',
              scopeModel: null,
              usedPercent: 10,
              resetsAt: null,
              observedAt: Number(at),
            },
          ],
        })
    })

    afterAll(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('shows the second user in the organization no private machine, account or usage', async () => {
      const fleet = await fleetStatus(organizationId, undefined, undefined, bob)
      expect(fleet.data?.machines.map((m) => m.id).sort()).toEqual([
        'm-bob',
        'm-shared',
      ])
      expect(fleet.data?.accounts.map((a) => a.accountRef).sort()).toEqual(
        [refB, refShared].sort()
      )
      const accounts = await listAccounts(organizationId, {}, bob)
      expect(accounts.data?.accounts.map((a) => a.accountRef).sort()).toEqual(
        [refB, refShared].sort()
      )
      const usage = await usageSummary(
        organizationId,
        { since: '2020-01-01' } as never,
        undefined,
        bob
      )
      expect(usage.data?.limits.map((l) => l.accountRef).sort()).toEqual(
        [refB, refShared].sort()
      )
      const owner = await fleetStatus(
        organizationId,
        undefined,
        undefined,
        alice
      )
      expect(owner.data?.machines.map((m) => m.id).sort()).toEqual([
        'm-alice',
        'm-shared',
      ])
    })

    it('keeps the unfiltered view for a service credential', async () => {
      const fleet = await fleetStatus(organizationId)
      expect(fleet.data?.machines).toHaveLength(3)
    })

    it('grants one collector per account and hands over after the lease lapses', async () => {
      const now = at
      const first = await acquireCollectionLeases(
        tenantId,
        'm-alice',
        [refA, refB],
        now
      )
      expect(first.granted.sort()).toEqual([refA, refB].sort())
      const second = await acquireCollectionLeases(
        tenantId,
        'm-bob',
        [refA, refShared],
        now + 5n
      )
      expect(second.granted).toEqual([refShared])
      expect(second.held).toEqual([
        expect.objectContaining({
          accountRef: refA,
          holderMachineId: 'm-alice',
        }),
      ])
      // The holder renews; a rival still cannot take it.
      await acquireCollectionLeases(tenantId, 'm-alice', [refA], now + 300n)
      const rival = await acquireCollectionLeases(
        tenantId,
        'm-bob',
        [refA],
        now + 700n
      )
      expect(rival.granted).toEqual([])
      const lapsed = await acquireCollectionLeases(
        tenantId,
        'm-bob',
        [refA],
        now + 1000n
      )
      expect(lapsed.granted).toEqual([refA])
    })

    it('races for one account: exactly one machine wins', async () => {
      const ref = 'd'.repeat(64)
      const results = await Promise.all(
        ['m-alice', 'm-bob', 'm-shared'].map((machine) =>
          acquireCollectionLeases(tenantId, machine, [ref], at)
        )
      )
      expect(results.filter((r) => r.granted.length === 1)).toHaveLength(1)
    })

    it('keeps one account-wide row per window (NULLs are equal in the key)', async () => {
      await expect(
        prisma.agentLimitSnapshot.create({
          data: {
            id: `dup_${suffix}`,
            tenantId,
            observedOnMachineId: 'm-alice',
            harnessKey: 'claude',
            accountRef: refA,
            bucket: 'claude',
            windowKind: 'weekly',
            scopeModel: null,
            observedAt: at,
          },
        })
      ).rejects.toMatchObject({ code: 'P2002' })
    })

    it('writes history only on change and ignores redelivery and older readings', async () => {
      const base = {
        observedOnMachineId: 'm-alice',
        harnessKey: 'claude',
        accountRef: refA,
        bucket: 'claude',
        windowKind: 'daily',
        windowMinutes: 1440,
        state: 'available' as const,
        provenance: 'reported' as const,
        scopeModel: null,
        resetsAt: null,
      }
      const post = (usedPercent: number, observedAt: number) =>
        recordLimitSnapshots(organizationId, {
          snapshots: [{ ...base, usedPercent, observedAt }],
        })
      const rows = () =>
        prisma.agentLimitReading.count({
          where: { tenantId, accountRef: refA, windowKind: 'daily' },
        })
      const t = Number(at)
      await post(10, t)
      await post(10, t + 60) // identical: only observedAt moves
      await post(10.4, t + 120) // under a point: no row
      await post(12, t + 180) // a point or more: row
      await post(12, t + 180) // redelivery: no row
      await post(50, t + 100) // older than the stored reading: ignored
      expect(await rows()).toBe(2)
      const latest = await prisma.agentLimitSnapshot.findFirst({
        where: { tenantId, accountRef: refA, windowKind: 'daily' },
      })
      expect(latest?.usedPercent).toBe(12)
      expect(latest?.observedAt).toBe(BigInt(t + 180))
    })

    it('folds readings older than 90 days into hourly rows and drops hourly rows after a year', async () => {
      const old = at - BigInt(100 * 86_400)
      const key = {
        tenantId,
        observedOnMachineId: 'm-alice',
        harnessKey: 'claude',
        accountRef: refB,
        bucket: 'claude',
        windowKind: 'old',
        scopeModel: '',
        state: 'available',
      }
      const hour = (old / 3600n) * 3600n
      await prisma.agentLimitReading.createMany({
        data: [
          {
            id: `r1_${suffix}`,
            ...key,
            usedPercent: 10,
            observedAt: hour + 10n,
          },
          {
            id: `r2_${suffix}`,
            ...key,
            usedPercent: 30,
            observedAt: hour + 20n,
          },
        ],
      })
      await prisma.agentLimitReadingHourly.create({
        data: {
          tenantId,
          harnessKey: 'claude',
          accountRef: refB,
          bucket: 'claude',
          windowKind: 'ancient',
          scopeModel: '',
          hourStart: at - BigInt(400 * 86_400),
          lastState: 'available',
          readings: 1,
        },
      })
      await pruneUsageHistory(at)
      const hourly = await prisma.agentLimitReadingHourly.findMany({
        where: { tenantId, accountRef: refB },
      })
      expect(hourly).toHaveLength(1)
      expect(hourly[0]).toMatchObject({
        windowKind: 'old',
        readings: 2,
      })
      expect(
        [
          hourly[0]?.minPercent,
          hourly[0]?.maxPercent,
          hourly[0]?.lastPercent,
        ].map(Number)
      ).toEqual([10, 30, 30])
      expect(
        await prisma.agentLimitReading.count({
          where: { tenantId, windowKind: 'old' },
        })
      ).toBe(0)
    })
  }
)
