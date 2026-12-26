import type {
  RecordUsageInput,
  UsageFigures,
  UsageSummaryGroupBy,
  UsageSummaryQuery,
} from '@876/projects'
import { usageSummaryQuerySchema } from '@876/projects'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../db/index.js'
import {
  createUsageOrganization,
  usageReading as reading,
} from './__tests__/usage.fixture.js'
import type { UsageMoneyViewer } from './delivery.fleet-access.js'
import { recordUsage } from './delivery.usage-records.js'
import { getExecutionUsage, usageSummary } from './delivery.usage.js'

const ADMIN: UsageMoneyViewer = { all: true, userId: null }
const MEMBER: UsageMoneyViewer = { all: false, userId: 'user_member' }

/**
 * One Run of a plan. Input tokens, each a different power of two:
 *
 *   orchestrator 1
 *     worker 2, its sub-agent 4            Brief one, phase one
 *       helper 8                           no Brief of its own
 *     failed attempt 16                    Brief two, phase two
 *     its continuation 32                  Brief two
 *     reviewer, never read                 no usage at all
 */
describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'usage by the structure of the work in Postgres',
  () => {
    let org: Awaited<ReturnType<typeof createUsageOrganization>>
    let ids: Record<
      | 'plan'
      | 'phaseOne'
      | 'phaseTwo'
      | 'phaseThree'
      | 'one'
      | 'two'
      | 'session'
      | 'lead'
      | 'worker'
      | 'helper'
      | 'failed'
      | 'retry'
      | 'reviewer',
      string
    >
    let other: { projectId: string; issueId: string }

    async function send(
      executionId: string,
      tokens: number,
      overrides: Parameters<typeof reading>[1] = {},
      body: Partial<RecordUsageInput> = { final: true }
    ) {
      const { error } = await recordUsage(org.organizationId, executionId, {
        observations: [
          reading(`${executionId}_${tokens}`, {
            inputTokens: tokens,
            cachedInputTokens: 0,
            cacheWrite1hTokens: 0,
            outputTokens: 0,
            ...overrides,
          }),
        ],
        ...body,
      })
      if (error) throw new Error(error.code)
    }

    const summary = async (
      query: UsageSummaryQuery,
      viewer = ADMIN,
      projectIds?: string[]
    ) =>
      usageSummary(
        org.organizationId,
        usageSummaryQuerySchema.parse(query),
        projectIds,
        undefined,
        viewer
      )
    /** Input tokens of each group. */
    const tokensBy = async (
      groupBy: UsageSummaryGroupBy,
      query: UsageSummaryQuery = { runId: org.runId }
    ) => {
      const { data, error } = await summary({ groupBy, ...query })
      if (error) throw new Error(error.code)
      return Object.fromEntries(
        data!.groups.map((group) => [group.key, group.inputTokens])
      )
    }
    const totalOf = async (query: UsageSummaryQuery) =>
      (await summary(query)).data?.total.inputTokens

    beforeAll(async () => {
      org = await createUsageOrganization()
      other = await org.addProject('other')
      const { tenantId, stamps, runId } = org
      const { projectId } = org.main
      const plan = org.id('plan')
      await prisma.plan.create({
        data: {
          id: plan,
          tenantId,
          projectId,
          key: 'accounting',
          title: 'Accounting',
          kind: 'plan',
          ...stamps,
        },
      })
      await prisma.run.update({ where: { id: runId }, data: { planId: plan } })
      const phase = async (number: number) => {
        const id = org.id(`phase${number}`)
        await prisma.planPhase.create({
          data: {
            id,
            tenantId,
            projectId,
            planId: plan,
            number,
            title: `Phase ${number}`,
            ...stamps,
          },
        })
        return id
      }
      const brief = async (key: string, phaseId: string) => {
        const id = org.id(`impbrf_${key}`)
        await prisma.brief.create({
          data: {
            id,
            tenantId,
            runId,
            phaseId,
            key,
            title: `Brief ${key}`,
            bodyMarkdown: '',
            scopePaths: [],
            forbiddenPaths: [],
            ...stamps,
          },
        })
        return id
      }
      const [phaseOne, phaseTwo, phaseThree] = [
        await phase(1),
        await phase(2),
        await phase(3),
      ]
      const [one, two] = [
        await brief('one', phaseOne),
        await brief('two', phaseTwo),
      ]
      const session = org.id('session')
      await prisma.harnessSession.create({
        data: {
          id: session,
          tenantId,
          projectId,
          startedAt: stamps.createdAt,
          lastSeenAt: stamps.createdAt,
          ...stamps,
        },
      })
      const startedAt = stamps.createdAt
      const lead = await org.addExecution('lead', {
        role: 'orchestrator',
        status: 'completed',
        sessionTitle: 'Accounting run',
        harnessSessionId: session,
        startedAt,
      })
      const child = (
        name: string,
        data: Parameters<typeof org.addExecution>[1]
      ) =>
        org.addExecution(name, {
          parentExecutionId: lead,
          status: 'completed',
          startedAt,
          ...data,
        })
      const worker = await child('worker', { briefId: one, role: 'worker' })
      const helper = await child('helper', {
        parentExecutionId: worker,
        role: 'researcher',
      })
      const failed = await child('failed', { briefId: two, status: 'failed' })
      const retry = await child('retry', {
        briefId: two,
        continuationOfExecutionId: failed,
      })
      const reviewer = await child('reviewer', { role: 'reviewer' })
      ids = {
        plan,
        phaseOne,
        phaseTwo,
        phaseThree,
        one,
        two,
        session,
        lead,
        worker,
        helper,
        failed,
        retry,
        reviewer,
      }
      for (const [kind, ownerUserId, visibility] of [
        ['mine', 'user_member', 'private'],
        ['theirs', 'user_owner', 'private'],
        ['shared', 'user_owner', 'organization'],
      ] as const)
        await prisma.account.create({
          data: {
            id: org.id(`acct_${kind}`),
            tenantId,
            accountRef: org.id(kind),
            ownerUserId,
            visibility,
            providerKey: 'anthropic',
            label: `Account ${kind}`,
            kind: 'subscription',
            ...stamps,
          },
        })
      await send(lead, 1, { accountRef: org.id('mine') })
      await send(worker, 2, { accountRef: org.id('theirs') }, {})
      await send(worker, 4, {
        accountRef: org.id('theirs'),
        nativeAgentId: 'agent_1',
        querySource: 'subagent',
      })
      await send(helper, 8, { accountRef: org.id('shared') })
      await send(failed, 16)
      await send(retry, 32)
    })
    afterAll(async () => {
      await org.remove()
      await disconnectDb()
    })

    it('counts work for the Brief, phase, plan, role and stage it belongs to', async () => {
      expect(await tokensBy('brief')).toEqual({
        none: 1,
        [ids.one]: 14,
        [ids.two]: 48,
      })
      expect(await tokensBy('phase')).toEqual({
        none: 1,
        [ids.phaseOne]: 14,
        [ids.phaseTwo]: 48,
      })
      expect(await tokensBy('plan')).toEqual({ none: 1, [ids.plan]: 62 })
      expect(await tokensBy('role')).toEqual({
        orchestrator: 1,
        implementer: 54,
        researcher: 8,
        reviewer: null,
      })
      expect(await tokensBy('stage')).toEqual({
        failed: 16,
        planning: 9,
        implementation: 38,
        review: null,
      })
      expect(await tokensBy('session')).toEqual({ none: 62, [ids.session]: 1 })
    })

    it('gives every grouping the same total, with the session that was never read', async () => {
      for (const groupBy of [
        'day',
        'model',
        'harness',
        'project',
        'user',
        'run',
        'execution',
        'reasoning',
        'brief',
        'phase',
        'plan',
        'session',
        'role',
        'account',
        'funding',
        'stage',
      ] as const) {
        const { data } = await summary({ groupBy, runId: org.runId })
        expect(data!.total, groupBy).toMatchObject({
          inputTokens: 63,
          requests: 6,
          executions: 6,
          completeness: 'partial',
          incompleteExecutions: 1,
        })
        expect(
          data!.groups.reduce((sum, group) => sum + (group.inputTokens ?? 0), 0)
        ).toBe(63)
      }
    })

    it('adds what a limit leaves out to the rest', async () => {
      const { data } = await summary({
        groupBy: 'execution',
        runId: org.runId,
        limit: 2,
      })
      expect(data!.groups.map((group) => group.inputTokens)).toEqual([32, 16])
      expect(data!.rest).toMatchObject({
        groups: 4,
        inputTokens: 15,
        executions: 4,
        incompleteExecutions: 1,
      })
      expect(data!.total.inputTokens).toBe(63)
    })

    it('splits each day by the same five largest keys, and adds up the others', async () => {
      const runId = await org.addRun(org.main)
      const day = 86_400
      const at = org.at - 100 * day
      const date = (seconds: number) =>
        new Date(seconds * 1000).toISOString().slice(0, 10)
      const names = Array.from({ length: 7 }, (_, index) => `split_${index}`)
      for (const [index, name] of names.entries()) {
        const id = await org.addExecution(name, {
          runId,
          startedAt: BigInt(at),
        })
        // The first day turns the order around, so a rank per day would differ.
        await send(id, 1_000 - index, { observedAt: at }, {})
        await send(id, 10_000 + index * 1_000, { observedAt: at + day })
      }
      const { data } = await summary({
        since: date(at),
        until: date(at + day),
        groupBy: 'day',
        splitBy: 'execution',
        rankBy: 'tokens',
        runId,
      })
      const largest = [6, 5, 4, 3, 2].map((index) =>
        org.id(`agex_split_${index}`)
      )
      expect(data!.groups.map((group) => group.key)).toEqual([
        date(at),
        date(at + day),
      ])
      for (const group of data!.groups) {
        expect(group.split!.map((part) => part.key)).toEqual([
          ...largest,
          'other',
        ])
        expect(
          group.split!.reduce(
            (sum, { figures }) => sum + figures.inputTokens!,
            0
          )
        ).toBe(group.inputTokens)
        expect(group.split!.at(-1)!.figures.executions).toBe(2)
      }
      expect(data!.splitGroups!.map((group) => group.key)).toEqual([
        ...largest,
        org.id('agex_split_1'),
        org.id('agex_split_0'),
      ])
    })

    it('keeps the amounts of each currency apart', async () => {
      const runId = await org.addRun(org.main)
      for (const [name, apiValue, currency] of [
        ['euro_a', '0.1', 'EUR'],
        ['euro_b', '0.2', 'EUR'],
        ['dollar', '3', 'USD'],
      ] as const) {
        const executionId = await org.addExecution(name, { runId })
        await send(executionId, 10)
        await prisma.usageDailyTotal.updateMany({
          where: { executionId },
          data: { apiValue, apiValueCurrency: currency },
        })
      }
      const { data } = await summary({
        groupBy: 'day',
        splitBy: 'execution',
        runId,
      })
      expect(data!.total).toMatchObject({
        apiValue: null,
        currency: null,
        currencies: [
          { currency: 'EUR', apiValue: '0.3', cash: null },
          { currency: 'USD', apiValue: '3', cash: null },
        ],
      })
      expect(data!.groups[0]!.split![0]!.figures).toMatchObject({
        apiValue: '3',
        currency: 'USD',
      })
      expect(data!.groups[0]!.split![0]!.figures.currencies).toBeUndefined()
    })

    it('splits by account without the name of a private one', async () => {
      const { data } = await summary(
        { groupBy: 'day', splitBy: 'account', runId: org.runId },
        MEMBER,
        [org.main.projectId]
      )
      expect(
        data!.groups[0]!.split!.map(({ key, label, figures }) => [
          key,
          label,
          figures.inputTokens,
        ])
      ).toEqual([
        ['unknown', null, 48],
        [org.id('acct_shared'), 'Account shared', 8],
        ['private', 'Private account', 6],
        [org.id('acct_mine'), 'Account mine', 1],
      ])
    })

    it('names groups, and hides the account of another person', async () => {
      const labels = async (
        groupBy: UsageSummaryGroupBy,
        viewer = ADMIN,
        projectIds?: string[]
      ) => {
        const { data } = await summary(
          { groupBy, runId: org.runId },
          viewer,
          projectIds
        )
        return Object.fromEntries(
          data!.groups.map(({ key, label, inputTokens }) => [
            key,
            [label, inputTokens],
          ])
        )
      }
      expect(await labels('brief')).toMatchObject({
        [ids.one]: ['Brief one', 14],
        none: [null, 1],
      })
      expect(await labels('session')).toMatchObject({
        [ids.session]: ['Accounting run', 1],
      })
      expect(await labels('account', ADMIN)).toMatchObject({
        [org.id('acct_theirs')]: ['Account theirs', 6],
      })
      expect(await labels('account', MEMBER)).toEqual({
        [org.id('acct_mine')]: ['Account mine', 1],
        [org.id('acct_shared')]: ['Account shared', 8],
        private: ['Private account', 6],
        unknown: [null, 48],
      })
    })

    it('moves usage with a Brief that moves to another phase', async () => {
      const move = (phaseId: string) =>
        prisma.brief.update({ where: { id: ids.one }, data: { phaseId } })
      await move(ids.phaseThree)
      expect(await tokensBy('phase')).toEqual({
        none: 1,
        [ids.phaseTwo]: 48,
        [ids.phaseThree]: 14,
      })
      await move(ids.phaseOne)
    })

    it('shows an execution alone, with everything below it, and by agent', async () => {
      const read = async (executionId: string, viewer = ADMIN) =>
        (await getExecutionUsage(org.organizationId, executionId, viewer)).data!
      const input = (figures: UsageFigures) => figures.inputTokens
      const lead = await read(ids.lead)
      expect([input(lead.own), input(lead.inclusive)]).toEqual([1, 63])
      expect(lead.own.completeness).toBe('complete')
      // The reviewer has no record at all, and still makes the whole partial.
      expect(lead.inclusive).toMatchObject({
        completeness: 'partial',
        executions: 6,
        incompleteExecutions: 1,
      })
      const worker = await read(ids.worker)
      expect([input(worker.own), input(worker.inclusive)]).toEqual([6, 14])
      expect(
        worker.agents.map((agent) => [
          agent.agentId,
          agent.requests,
          input(agent.figures),
        ])
      ).toEqual([
        [null, 1, 2],
        ['agent_1', 1, 4],
      ])
      const retry = await read(ids.retry)
      expect(retry.inclusive).toEqual(retry.own)
      expect([retry.own.inputTokens, retry.continuationOf]).toEqual([
        32,
        ids.failed,
      ])
      const reviewer = await read(ids.reviewer)
      expect(reviewer.own).toMatchObject({
        completeness: 'unavailable',
        inputTokens: null,
        executions: 1,
      })
      expect(reviewer.inclusive).toEqual(reviewer.own)
      // What the owner paid stays with the owner, for each agent too.
      const hidden = await read(ids.worker, MEMBER)
      expect(hidden.agents.map((agent) => agent.figures.restricted)).toEqual([
        true,
        true,
      ])
      expect(await tokensBy('agent', { executionId: ids.worker })).toEqual({
        main: 2,
        agent_1: 4,
      })
    })

    it('filters by each part of the work, with and without what it started', async () => {
      expect(await totalOf({ planId: ids.plan })).toBe(63)
      expect(await totalOf({ planId: 'accounting', phaseId: '2' })).toBe(48)
      expect(await totalOf({ briefId: 'one', planId: 'accounting' })).toBe(14)
      expect(await totalOf({ briefId: ids.one, descendants: 'exclude' })).toBe(
        6
      )
      expect(await totalOf({ sessionId: ids.session })).toBe(63)
      expect(
        await totalOf({ sessionId: ids.session, descendants: 'exclude' })
      ).toBe(1)
      expect(
        await totalOf({
          runId: org.runId,
          role: 'implementer',
          descendants: 'exclude',
        })
      ).toBe(54)
      // An execution and its parent both match, and it counts once.
      expect(await totalOf({ runId: org.runId, role: 'implementer' })).toBe(62)
      expect(
        await totalOf({ runId: org.runId, accountId: org.id('acct_theirs') })
      ).toBe(6)
      expect(await totalOf({ issueId: 'main-1', briefId: ids.two })).toBe(48)
    })

    it('answers not found for work that the viewer may not read', async () => {
      const readable = [other.projectId]
      const { data } = await summary(
        { issueId: other.issueId },
        MEMBER,
        readable
      )
      expect(data!.total.requests).toBe(0)
      for (const [query, code] of [
        [{ runId: org.runId }, 'projects/run-not-found'],
        [{ issueId: org.main.issueId }, 'projects/issue-not-found'],
        [{ issueId: 'MAIN-1' }, 'projects/issue-not-found'],
        [{ briefId: ids.one }, 'projects/brief-not-found'],
        [{ phaseId: ids.phaseOne }, 'projects/plan-phase-not-found'],
        [{ planId: ids.plan }, 'projects/plan-not-found'],
        [{ planId: 'accounting' }, 'projects/plan-not-found'],
        [{ executionId: ids.lead }, 'projects/execution-not-found'],
        [
          { executionId: ids.lead, groupBy: 'agent' },
          'projects/execution-not-found',
        ],
        [{ sessionId: ids.session }, 'projects/harness-session-not-found'],
        [
          { since: '2026-01-01', accountId: org.id('acct_theirs') },
          'projects/account-not-found',
        ],
      ] satisfies [UsageSummaryQuery, string][])
        expect(
          (await summary(query, MEMBER, readable)).error?.code,
          JSON.stringify(query)
        ).toBe(code)
    })

    it('leaves out what was started in a project that the viewer may not read', async () => {
      const secretRun = await org.addRun(other)
      const secret = await org.addExecution('secret', {
        runId: secretRun,
        parentExecutionId: ids.retry,
        startedAt: org.stamps.createdAt,
      })
      await send(secret, 64)
      const readable = [org.main.projectId]
      const { data } = await getExecutionUsage(
        org.organizationId,
        ids.lead,
        MEMBER,
        readable
      )
      expect(data!.inclusive).toMatchObject({ inputTokens: 63, executions: 6 })
      const limited = await summary(
        { runId: org.runId, groupBy: 'project', limit: 1 },
        MEMBER,
        readable
      )
      expect(limited.data!.rest).toBeNull()
      expect(limited.data!.total.inputTokens).toBe(63)
      await prisma.execution.delete({ where: { id: secret } })
      await prisma.usageObservation.deleteMany({
        where: { executionId: secret },
      })
    })
  }
)
