import { randomUUID } from 'node:crypto'
import type {
  RecordUsageInput,
  UsageObservationInput,
  UsageSummaryGroupBy,
} from '@876/projects'
import type { UsageBudget } from '@876/projects/preferences'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../db/index.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { recomputeUsageBackfill } from '../../scripts/recompute-usage.js'
import {
  createUsageOrganization,
  usageReading as reading,
} from './__tests__/usage.fixture.js'
import type { UsageMoneyViewer } from './delivery.fleet-access.js'
import { recordClientUsage, recordUsage } from './delivery.usage-records.js'
import { usageSummary } from './delivery.usage.js'

const ADMIN: UsageMoneyViewer = { all: true, userId: null }
const DAY = 86_400

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'daily usage totals in Postgres',
  () => {
    let org: Awaited<ReturnType<typeof createUsageOrganization>>
    let maker: string
    let model: string
    beforeAll(async () => {
      org = await createUsageOrganization()
      maker = org.id('maker')
      model = org.id('model')
      await prisma.aiProvider.create({
        data: { id: org.id('aiprv'), key: maker, name: 'Maker', ...org.stamps },
      })
      await prisma.aiModel.create({
        data: {
          id: org.id('aimdl'),
          key: model,
          name: 'Model',
          providerKey: maker,
          aliases: [],
          ...org.stamps,
        },
      })
      await prisma.aiRoute.create({
        data: {
          id: org.id('airte'),
          key: `direct:${maker}`,
          name: 'Direct',
          ...org.stamps,
        },
      })
      await prisma.aiModelRoutePricing.create({
        data: {
          id: org.id('aimrp'),
          modelKey: model,
          routeKey: `direct:${maker}`,
          providerKey: maker,
          inputPerMillion: 2,
          outputPerMillion: 10,
          effectiveFrom: 0n,
          createdAt: org.stamps.createdAt,
        },
      })
      for (const kind of ['subscription', 'api'])
        await prisma.account.create({
          data: {
            id: org.id(`acct_${kind}`),
            tenantId: org.tenantId,
            accountRef: org.id(kind),
            ownerUserId: 'user_owner',
            providerKey: maker,
            label: kind,
            kind,
            ...org.stamps,
          },
        })
    })
    afterAll(async () => {
      await prisma.preferenceValue.deleteMany({
        where: { organizationId: org.organizationId },
      })
      await org.remove()
      await prisma.aiModel.delete({ where: { key: model } })
      await prisma.aiRoute.delete({ where: { key: `direct:${maker}` } })
      await prisma.aiProvider.delete({ where: { key: maker } })
      await disconnectDb()
    })

    /** One request worth 1 USD at API prices. */
    const dollar = (
      key: string,
      overrides: Partial<UsageObservationInput> = {}
    ) =>
      reading(org.id(key), {
        rawModel: model,
        inputTokens: 500_000,
        cachedInputTokens: 0,
        cacheWrite1hTokens: 0,
        outputTokens: 0,
        ...overrides,
      })

    async function send(executionId: string, body: RecordUsageInput) {
      const { error } = await recordUsage(org.organizationId, executionId, body)
      if (error) throw new Error(error.code)
    }

    const daysOf = async (executionId: string) =>
      (
        await prisma.usageDailyTotal.findMany({
          where: { tenantId: org.tenantId, executionId },
          orderBy: { day: 'asc' },
        })
      ).map((row) => [row.day, row.requests, Number(row.inputTokens)])

    /** Daily rows, the total of the execution and a plain sum over the records. */
    async function expectAgreement(executionId: string) {
      const where = { tenantId: org.tenantId, executionId }
      const records = await prisma.usageObservation.findMany({ where })
      const counted = records.some((row) => row.source !== 'self-report')
        ? records.filter((row) => row.source !== 'self-report')
        : records
      const days = await prisma.usageDailyTotal.findMany({ where })
      const total = await prisma.executionUsage.findFirstOrThrow({ where })
      const input = counted.reduce((sum, row) => sum + row.inputTokens!, 0)
      expect(days.reduce((sum, row) => sum + row.requests, 0)).toBe(
        counted.length
      )
      expect(days.reduce((sum, row) => sum + row.inputTokens!, 0n)).toBe(
        BigInt(input)
      )
      expect(total.requestCount).toBe(counted.length)
      expect(Number(total.inputTokens)).toBe(input)
      const values = days.flatMap((row) => row.apiValue ?? [])
      expect(total.apiValue?.toFixed() ?? null).toBe(
        values.length === 0
          ? null
          : values.reduce((sum, value) => sum.add(value)).toFixed()
      )
    }

    it('follows every change of the records', async () => {
      const midnight = Math.ceil(org.at / DAY) * DAY
      const [before, after] = [midnight - DAY, midnight].map((at) =>
        new Date(at * 1000).toISOString().slice(0, 10)
      )
      const session = { nativeSessionId: 'days' }
      const first = await org.addExecution('days', {
        nativeRef: 'claude-code:days',
      })
      await recordClientUsage(org.tenantId, first, { inputTokens: 9_000_000 })
      await expectAgreement(first)
      expect(await daysOf(first)).toHaveLength(1)

      // The first real records replace what the agent said, on its own day too.
      await send(first, {
        observations: [
          dollar('late', { ...session, observedAt: midnight - 1 }),
          dollar('early', { ...session, observedAt: midnight }),
        ],
      })
      expect(await daysOf(first)).toEqual([
        [before, 1, 500_000],
        [after, 1, 500_000],
      ])
      await expectAgreement(first)

      await send(first, {
        observations: [
          dollar('late', {
            ...session,
            observedAt: midnight - 1,
            inputTokens: 1_000_000,
          }),
        ],
      })
      expect((await daysOf(first))[0]).toEqual([before, 1, 1_000_000])
      await expectAgreement(first)

      // Another execution goes on with the session, and owns its later requests.
      await prisma.execution.update({
        where: { id: first },
        data: { finishedAt: BigInt(midnight - 1) },
      })
      const second = await org.addExecution('days_next', {
        nativeRef: 'claude-code:days',
        startedAt: BigInt(midnight),
        createdAt: BigInt(midnight),
      })
      const scan = (observations: UsageObservationInput[]) => ({
        observations,
        scan: { id: randomUUID(), nativeSessionId: 'days', done: true },
      })
      await send(
        second,
        scan([
          dollar('late', { ...session, observedAt: midnight - 1 }),
          dollar('early', { ...session, observedAt: midnight }),
        ])
      )
      expect(await daysOf(first)).toEqual([[before, 1, 500_000]])
      expect(await daysOf(second)).toEqual([[after, 1, 500_000]])
      await expectAgreement(first)
      await expectAgreement(second)

      await send(
        second,
        scan([dollar('early', { ...session, observedAt: midnight })])
      )
      // Without a record of the tool, the agent's own report counts again.
      expect(await daysOf(first)).toEqual([[expect.any(String), 1, 9_000_000]])
      await expectAgreement(first)
      await expectAgreement(second)
    })

    it('gives every grouping the same total as the records', async () => {
      const runId = await org.addRun(org.main)
      const parent = await org.addExecution('groups', { runId })
      const child = await org.addExecution('groups_child', {
        runId,
        parentExecutionId: parent,
        reasoningCanonical: 'high',
      })
      for (const [executionId, account] of [
        [parent, 'subscription'],
        [child, 'api'],
      ] as const)
        await send(executionId, {
          observations: [0, 1, 40].map((day) =>
            dollar(`${executionId}_${day}`, {
              accountRef: org.id(account),
              observedAt: org.at - day * DAY,
              ...(day === 1 ? { rawModel: 'no-price', harnessKey: 'x' } : {}),
            })
          ),
          final: true,
        })
      const day = (seconds: number) =>
        new Date(seconds * 1000).toISOString().slice(0, 10)
      const groupings: UsageSummaryGroupBy[] = [
        'day',
        'model',
        'harness',
        'project',
        'user',
        'run',
        'execution',
        'reasoning',
      ]
      for (const groupBy of groupings) {
        const { data } = await usageSummary(
          org.organizationId,
          { since: day(org.at - DAY), until: day(org.at), groupBy, runId },
          undefined,
          undefined,
          ADMIN
        )
        const { total, groups } = data!
        expect(total, groupBy).toMatchObject({
          inputTokens: 2_000_000,
          requests: 4,
          executions: 2,
          apiValue: '2',
          unpricedRequests: 2,
          // The subscription paid nothing more; the unpriced request is unknown.
          cash: '1',
          cashState: 'estimated',
          unknownFundingRequests: 1,
        })
        const sum = (field: 'inputTokens' | 'requests' | 'apiValue') =>
          groups.reduce((result, group) => result + Number(group[field]), 0)
        expect([sum('inputTokens'), sum('requests'), sum('apiValue')]).toEqual([
          2_000_000, 4, 2,
        ])
      }
      // Without the right to see payments, a part of them hides the whole.
      const { data } = await usageSummary(org.organizationId, {
        since: day(org.at),
        until: day(org.at),
        runId,
      })
      expect(data!.total).toMatchObject({ cash: null, restricted: true })
    })

    it('fills missing days, is quiet the second time, and drops days without records', async () => {
      const filled = await org.addExecution('fill')
      const gone = await org.addExecution('gone')
      for (const id of [filled, gone])
        await send(id, { observations: [dollar(`${id}_r`)] })
      await prisma.usageDailyTotal.deleteMany({
        where: { executionId: filled },
      })
      await prisma.usageObservation.deleteMany({
        where: { tenantId: org.tenantId, executionId: gone },
      })
      const dry = await recomputeUsageBackfill({ apply: false })
      expect(dry.changed).toBeGreaterThanOrEqual(2)
      expect(await daysOf(filled)).toEqual([])
      await recomputeUsageBackfill({ apply: true, pageSize: 1 })
      expect(await daysOf(filled)).toHaveLength(1)
      expect(await daysOf(gone)).toEqual([])
      expect((await recomputeUsageBackfill({ apply: true })).changed).toBe(0)
    })

    describe('a budget', () => {
      let runId: string
      let projectId: string
      let leader: string
      beforeEach(async () => {
        const project = await org.addProject(`b${randomUUID().slice(0, 6)}`)
        projectId = project.projectId
        runId = await org.addRun(project)
        const now = BigInt(nowUnixSeconds())
        leader = await org.addExecution(`lead_${projectId}`, { runId })
        await org.addExecution(`work_${projectId}`, {
          runId,
          parentExecutionId: leader,
          createdAt: now,
        })
      })
      const setBudget = (measure: UsageBudget['measure']) =>
        prisma.preferenceValue.create({
          data: {
            id: org.id(`pref_${projectId}`),
            organizationId: org.organizationId,
            key: 'usage.budget',
            scopeType: 'project',
            scopeId: projectId,
            value: {
              period: 'month',
              amount: 10,
              currency: 'USD',
              warnAtPercent: [80, 20],
              measure,
            },
            createdAt: org.stamps.createdAt,
            updatedAt: org.stamps.updatedAt,
          },
        })
      const use = (key: string, account: string | null, count = 1) =>
        send(org.id(`agex_work_${projectId}`), {
          observations: Array.from({ length: count }, (_, index) =>
            dollar(`${projectId}_${key}_${index}`, {
              observedAt: nowUnixSeconds(),
              ...(account ? { accountRef: org.id(account) } : {}),
            })
          ),
        })
      const warnings = async () =>
        (
          await prisma.executionNotice.findMany({
            where: { tenantId: org.tenantId, recipientExecutionId: leader },
            orderBy: { createdAt: 'asc' },
          })
        ).map((notice) => notice.summary)

      it('for paid usage leaves out subscriptions and names unknown payments', async () => {
        await setBudget('cash')
        await use('plan', 'subscription', 9)
        await use('unknown', null, 2)
        expect(await warnings()).toEqual([])
        await use('paid', 'api', 3)
        const warning = [
          expect.stringMatching(
            /^Paid usage reached 20% of 10 USD this month in \w+\. 2 requests with unknown payment are not included\.$/
          ),
        ]
        expect(await warnings()).toEqual(warning)
        await use('more', 'api')
        expect(await warnings()).toEqual(warning)
      })

      it('for the API-price value counts everything', async () => {
        await setBudget('api-value')
        await use('plan', 'subscription', 9)
        expect((await warnings()).sort()).toEqual([
          expect.stringMatching(/^API-price value reached 20% of 10 USD/),
          expect.stringMatching(/^API-price value reached 80% of 10 USD/),
        ])
      })
    })
  }
)
