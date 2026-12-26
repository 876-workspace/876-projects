import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../db/index.js'
import { retrieveAiUsage } from '../reports/reports.ai-repository.js'
import { calculateAiApiEquivalentCost } from '../statistics/ai-metric-runners.js'
import {
  createUsageOrganization,
  usageReading as reading,
} from './__tests__/usage.fixture.js'
import type { UsageMoneyViewer } from './delivery.fleet-access.js'
import { recordUsage } from './delivery.usage-records.js'
import { getExecutionUsage, usageSummary } from './delivery.usage.js'

const ADMIN: UsageMoneyViewer = { all: true, userId: null }
const OWNER: UsageMoneyViewer = { all: false, userId: 'user_owner' }
const MEMBER: UsageMoneyViewer = { all: false, userId: 'user_member' }

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'the money of usage in Postgres',
  () => {
    let org: Awaited<ReturnType<typeof createUsageOrganization>>
    let maker: string
    let model: string
    const day = () => new Date(org.at * 1000).toISOString().slice(0, 10)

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
          cachedInputPerMillion: 0.1,
          cacheWritePerMillion: 2.5,
          cacheWrite1hPerMillion: 4,
          effectiveFrom: 0n,
          createdAt: org.stamps.createdAt,
        },
      })
      for (const [name, ownerUserId, kind] of [
        ['mine', 'user_owner', 'subscription'],
        ['theirs', 'user_other', 'api'],
      ] as const)
        await prisma.account.create({
          data: {
            id: org.id(`acct_${name}`),
            tenantId: org.tenantId,
            accountRef: org.id(name),
            ownerUserId,
            visibility: 'organization',
            providerKey: maker,
            label: name,
            kind,
            ...org.stamps,
          },
        })
    })
    afterAll(async () => {
      await org.remove()
      await prisma.aiModel.delete({ where: { key: model } })
      await prisma.aiRoute.delete({ where: { key: `direct:${maker}` } })
      await prisma.aiProvider.delete({ where: { key: maker } })
      await disconnectDb()
    })

    /** The worked example, 0.0167 USD, or a multiple of it. */
    const example = (key: string, overrides = {}) =>
      reading(org.id(key), {
        rawModel: model,
        inputTokens: 13_100,
        cachedInputTokens: 10_000,
        cacheWrite5mTokens: 1_000,
        cacheWrite1hTokens: 2_000,
        outputTokens: 500,
        reasoningTokens: 100,
        ...overrides,
      })

    async function send(
      executionId: string,
      observations: ReturnType<typeof reading>[]
    ) {
      const { error } = await recordUsage(org.organizationId, executionId, {
        observations,
        final: true,
      })
      if (error) throw new Error(error.code)
    }

    const summary = async (runId: string, viewer: UsageMoneyViewer) => {
      const { data } = await usageSummary(
        org.organizationId,
        {
          since: day(),
          until: day(),
          groupBy: 'execution',
          runId,
          include: 'share',
        },
        undefined,
        undefined,
        viewer
      )
      return data!
    }
    const execution = async (id: string, viewer: UsageMoneyViewer) => {
      const { data } = await getExecutionUsage(org.organizationId, id, viewer)
      return { ...data!.own, subscriptionShare: data!.subscriptionShare }
    }

    it('shows one value in the summary, the report, the statistics and the execution', async () => {
      const runId = await org.addRun(org.main)
      const id = await org.addExecution('one', {
        runId,
        modelKey: model,
        canonicalModelKey: model,
        finishedAt: org.stamps.createdAt,
      })
      await send(id, [
        example('one_a', { accountRef: org.id('mine') }),
        example('one_b', { accountRef: org.id('mine') }),
      ])
      const window = { from: org.at - 60, to: org.at + 60 }

      const figures = {
        inputTokens: 26_200,
        outputTokens: 1_000,
        apiValue: '0.0334',
        currency: 'USD',
        unpricedRequests: 0,
        cash: '0',
        cashState: 'none',
        restricted: false,
      }
      const { total, groups } = await summary(runId, OWNER)
      expect(total).toMatchObject({ ...figures, cacheSavings: '0.029' })
      expect(groups).toEqual([{ key: id, label: null, ...total }])
      expect(await execution(id, OWNER)).toMatchObject(figures)
      const [row] = (
        await retrieveAiUsage(
          org.tenantId,
          window,
          'canonical-model',
          false,
          undefined,
          OWNER
        )
      ).filter((entry) => entry.key === model)
      expect(row).toMatchObject(figures)
      const metric = await calculateAiApiEquivalentCost({
        tenantId: org.tenantId,
        scope: { type: 'organization' },
        access: null,
        filters: {},
        window,
        now: org.at,
        limit: 10,
      } as unknown as Parameters<typeof calculateAiApiEquivalentCost>[0])
      // In minor units: 3.34 cents.
      expect(metric.groups).toMatchObject([{ currency: 'USD', value: '3' }])
      const stored = await prisma.executionUsage.findUniqueOrThrow({
        where: {
          tenantId_executionId: { tenantId: org.tenantId, executionId: id },
        },
      })
      expect(stored.apiValue?.toString()).toBe('0.0334')
      expect(stored.cacheWrite1hTokens).toBe(4_000n)
    })

    it('hides a payment, and the whole group around it, from everyone but the owner and administrators', async () => {
      const runId = await org.addRun(org.main)
      const mine = await org.addExecution('mine', { runId })
      const theirs = await org.addExecution('theirs', { runId })
      await send(mine, [example('mine_a', { accountRef: org.id('mine') })])
      await send(theirs, [
        example('theirs_a', { accountRef: org.id('theirs') }),
      ])

      const hidden = { cash: null, cashState: 'unknown', restricted: true }
      expect(await execution(theirs, ADMIN)).toMatchObject({
        cash: '0.0167',
        cashState: 'estimated',
        restricted: false,
      })
      expect(await execution(theirs, OWNER)).toMatchObject({
        ...hidden,
        apiValue: '0.0167',
      })
      const byOwner = await summary(runId, OWNER)
      expect(byOwner.total).toMatchObject({ ...hidden, apiValue: '0.0334' })
      expect(byOwner.groups.find((group) => group.key === mine)).toMatchObject({
        cash: '0',
        restricted: false,
      })
      expect((await summary(runId, ADMIN)).total).toMatchObject({
        cash: '0.0167',
        restricted: false,
      })
      const report = await retrieveAiUsage(
        org.tenantId,
        { from: org.at - 60, to: org.at + 60 },
        'harness',
        false,
        undefined,
        MEMBER
      )
      expect(report).toEqual([expect.objectContaining(hidden)])
    })

    it('takes the account and the payment from the launch, and refuses a bill that the tool may not send', async () => {
      const bill = { billedCost: 1, billedCurrency: 'USD' }
      const byLaunch = await org.addExecution('launch')
      await prisma.executionLaunchProvenance.create({
        data: {
          tenantId: org.tenantId,
          executionId: byLaunch,
          launchSource: 'delegation',
          resolvedAccount: org.id('theirs'),
        },
      })
      await send(byLaunch, [
        example('launch_a', { source: 'harness-output', ...bill }),
        example('launch_b', bill),
        example('launch_c', { funding: 'local', source: 'telemetry', ...bill }),
      ])
      const rows = await prisma.usageObservation.findMany({
        where: { tenantId: org.tenantId, executionId: byLaunch },
        orderBy: { requestKey: 'asc' },
      })
      expect(
        rows.map((row) => [
          row.accountId,
          row.funding,
          row.billedCost?.toString(),
        ])
      ).toEqual([
        [org.id('acct_theirs'), 'api', '1'],
        [org.id('acct_theirs'), 'api', undefined],
        [org.id('acct_theirs'), 'local', undefined],
      ])
      expect(await execution(byLaunch, ADMIN)).toMatchObject({
        cash: '1.0167',
        cashState: 'mixed',
      })
      const unknown = await org.addExecution('nobody')
      await send(unknown, [example('nobody_a')])
      expect(await execution(unknown, MEMBER)).toMatchObject({
        cash: null,
        cashState: 'unknown',
        unknownFundingRequests: 1,
        restricted: false,
      })
    })

    it('gives a run its part of the plan', async () => {
      await prisma.aiPlan.create({
        data: {
          id: org.id('aipln'),
          tenantId: org.tenantId,
          providerKey: maker,
          key: 'max',
          name: 'Max',
          kind: 'consumer',
          ...org.stamps,
        },
      })
      await prisma.subscription.create({
        data: {
          id: org.id('sub'),
          tenantId: org.tenantId,
          accountId: org.id('acct_mine'),
          planId: org.id('aipln'),
          priceAmount: 100,
          currency: 'USD',
          period: 'month',
          startedAt: org.stamps.createdAt - 86_400n,
          ...org.stamps,
        },
      })
      // The account holds three examples: two of the first test, one of the second.
      const work = await prisma.usageObservation.findFirstOrThrow({
        where: { tenantId: org.tenantId, requestKey: org.id('mine_a') },
      })
      expect(await execution(work.executionId, MEMBER)).toMatchObject({
        subscriptionShare: null,
      })
      const { subscriptionShare } = await execution(work.executionId, OWNER)
      expect(subscriptionShare).toMatchObject({
        currency: 'USD',
        planName: 'Max',
        accountApiValue: '0.0501',
        accountIncompleteExecutions: 0,
      })
      expect(Number(subscriptionShare!.amount)).toBeCloseTo(100 / 3)
      const run = await summary(work.runId!, OWNER)
      expect(run.subscriptionShare?.amount).toBe(subscriptionShare!.amount)
    })

    it('stores an execution of more tokens than an integer holds', async () => {
      const id = await org.addExecution('large')
      const most = 2_147_483_647
      await send(id, [
        example('large_a', { inputTokens: most }),
        example('large_b', { inputTokens: most }),
      ])
      expect(await execution(id, ADMIN)).toMatchObject({
        inputTokens: 2 * most,
      })
    })
  }
)
