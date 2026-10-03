import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import {
  retrieveAiOverview,
  retrieveAiOutcomes,
  retrieveAiUsage,
  retrieveAiRetries,
  retrieveAiOrchestration,
  buildAiUsageQuery,
} from '../reports.ai-repository.js'

const tenantId = 'analytics_fixture_tenant'
const other = 'analytics_fixture_other'
const query = { from: 100, to: 200 }
describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'AI Delivery database aggregates',
  () => {
    beforeAll(async () => {
      for (const tenant of [tenantId, other]) {
        await prisma.tenant.create({
          data: {
            id: tenant,
            organizationId: tenant,
            createdAt: 1n,
            updatedAt: 1n,
          },
        })
        await prisma.project.create({
          data: {
            id: `${tenant}_project`,
            tenantId: tenant,
            name: 'Analytics',
            key: 'A',
            slug: 'analytics',
            createdAt: 1n,
            updatedAt: 1n,
          },
        })
        await prisma.issue.create({
          data: {
            id: `${tenant}_issue`,
            tenantId: tenant,
            projectId: `${tenant}_project`,
            number: 1,
            identifier: 'A-1',
            title: 'Analytics',
            createdAt: 1n,
            updatedAt: 1n,
          },
        })
        await prisma.implementationRun.create({
          data: {
            id: `${tenant}_run`,
            tenantId: tenant,
            projectId: `${tenant}_project`,
            issueId: `${tenant}_issue`,
            number: 1,
            title: 'Earlier run',
            strategy: 'delegated',
            targets: [],
            createdAt: 50n,
            updatedAt: 50n,
          },
        })
        await prisma.implementationBrief.create({
          data: {
            id: `${tenant}_brief`,
            tenantId: tenant,
            runId: `${tenant}_run`,
            key: 'retry',
            title: 'Retry work',
            bodyMarkdown: '',
            scopePaths: [],
            forbiddenPaths: [],
            createdAt: 50n,
            updatedAt: 50n,
          },
        })
        for (const [id, at, role, status, brief] of [
          ['old', 90, 'implementer', 'quota-exhausted', true],
          ['root', 110, 'orchestrator', 'completed', false],
          ['worker', 100, 'implementer', 'completed', true],
          ['failed', 160, 'reviewer', 'failed', false],
          ['boundary', 200, 'implementer', 'completed', false],
        ] as const) {
          await prisma.agentExecution.create({
            data: {
              id: `${tenant}_${id}`,
              tenantId: tenant,
              runId: `${tenant}_run`,
              role,
              status,
              briefId: brief ? `${tenant}_brief` : null,
              parentExecutionId: id === 'worker' ? `${tenant}_root` : null,
              modelKey: 'historical-model',
              modelProviderKey: 'historical-provider',
              harnessKey: 'codex-cli',
              routeKey: 'native',
              startedAt: BigInt(at),
              finishedAt: BigInt(at + 10),
              createdAt: BigInt(at),
              updatedAt: BigInt(at),
            },
          })
        }
        await prisma.agentExecutionReport.create({
          data: {
            id: `${tenant}_report`,
            tenantId: tenant,
            executionId: `${tenant}_worker`,
            sequence: 1,
            kind: 'implementation',
            status: 'final',
            outcome: 'completed',
            title: 'Report',
            bodyMarkdown: 'Evidence',
            submittedAt: 150n,
            finalizedAt: 150n,
            createdAt: 150n,
            updatedAt: 150n,
          },
        })
        await prisma.verificationCheck.create({
          data: {
            id: `${tenant}_check`,
            tenantId: tenant,
            runId: `${tenant}_run`,
            name: 'Check',
            kind: 'unit-test',
            status: 'passed',
            createdAt: 150n,
            updatedAt: 150n,
          },
        })
      }
    })
    afterAll(async () => {
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantId, other] } },
      })
      await disconnectDb()
    })
    it('counts own entity date cohorts and excludes other tenant and end boundary', async () => {
      expect(await retrieveAiOverview(tenantId, query)).toEqual({
        runs: 0,
        orchestratedRuns: 0,
        executions: 3,
        completedExecutions: 2,
        failedExecutions: 1,
        reports: 1,
        finalReports: 1,
        executionsMissingFinalReport: 2,
        verificationPassed: 1,
        verificationFailed: 0,
        distinctProjects: 1,
        distinctIssues: 1,
      })
    })
    it('groups every fixed dimension without multiplying executions by reports', async () => {
      for (const dimension of [
        'model',
        'provider',
        'harness',
        'route',
      ] as const) {
        const rows = await retrieveAiUsage(tenantId, query, dimension)
        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({
          executions: 3,
          orchestrator: 1,
          implementer: 1,
          reviewer: 1,
          completed: 2,
          failed: 1,
          finalReports: 1,
          averageDurationMs: 10000,
          distinctRuns: 1,
          distinctIssues: 1,
        })
      }
    })
    it('retains pre-period attempts when computing retries', async () => {
      const rows = await retrieveAiRetries(tenantId, query)
      expect(rows[0]).toMatchObject({
        executions: 3,
        retryExecutions: 1,
        failed: 1,
        quotaExhausted: 0,
        killed: 0,
      })
    })
    it('counts direct children and supports project restriction', async () => {
      expect(await retrieveAiOrchestration(tenantId, query)).toEqual({
        executions: 1,
        runs: 1,
        childExecutions: 1,
        averageChildrenPerOrchestrator: 1,
      })
      expect(
        await retrieveAiUsage(
          tenantId,
          { ...query, projectId: `${other}_project` },
          'model'
        )
      ).toEqual([])
    })
    it('keeps execution status, report outcome and acceptance independent', async () => {
      await prisma.agentExecution.update({
        where: { id: `${tenantId}_worker` },
        data: { accepted: true },
      })
      const extra = `${tenantId}_failure_report`
      try {
        await prisma.agentExecutionReport.create({
          data: {
            id: extra,
            tenantId,
            executionId: `${tenantId}_failed`,
            sequence: 1,
            kind: 'review',
            status: 'final',
            outcome: 'failed',
            title: 'Failure',
            bodyMarkdown: 'Failed',
            submittedAt: 170n,
            finalizedAt: 170n,
            createdAt: 170n,
            updatedAt: 170n,
          },
        })
        const result = await retrieveAiOutcomes(tenantId, query)
        expect(result.executions.reduce((sum, row) => sum + row.count, 0)).toBe(
          3
        )
        expect(
          result.executions.find((row) => row.status === 'failed')
        ).toMatchObject({ outcome: null, accepted: false, count: 1 })
        expect(
          result.reports.find((row) => row.outcome === 'failed')
        ).toMatchObject({ status: null, accepted: false, count: 1 })
        expect(
          result.reports.find((row) => row.outcome === 'completed')
        ).toMatchObject({ status: null, accepted: true, count: 1 })
      } finally {
        await prisma.agentExecutionReport.deleteMany({
          where: { id: extra, tenantId },
        })
        await prisma.agentExecution.update({
          where: { id: `${tenantId}_worker` },
          data: { accepted: false },
        })
      }
    })
    it('preserves exceptional terminal states and unknown report outcomes', async () => {
      const states = ['canceled', 'killed', 'quota-exhausted']
      const ids = states.map((status) => `${tenantId}_${status}`)
      const reportId = `${tenantId}_unknown_report`
      try {
        for (const status of states)
          await prisma.agentExecution.create({
            data: {
              id: `${tenantId}_${status}`,
              tenantId,
              runId: `${tenantId}_run`,
              role: 'implementer',
              status,
              createdAt: 120n,
              updatedAt: 120n,
            },
          })
        await prisma.agentExecutionReport.create({
          data: {
            id: reportId,
            tenantId,
            executionId: `${tenantId}_failed`,
            sequence: 1,
            kind: 'review',
            status: 'partial',
            outcome: null,
            title: 'Unknown',
            bodyMarkdown: 'Unknown',
            submittedAt: 150n,
            createdAt: 150n,
            updatedAt: 150n,
          },
        })
        const result = await retrieveAiOutcomes(tenantId, query)
        expect(
          result.executions
            .filter((row) => states.includes(row.status ?? ''))
            .map((row) => row.status)
            .sort()
        ).toEqual(states.sort())
        expect(
          result.reports.find((row) => row.outcome === null)
        ).toMatchObject({ status: null, count: 1 })
        expect(
          result.executions.find((row) => row.status === 'killed')
        ).toMatchObject({ modelKey: null, harnessKey: null, routeKey: null })
      } finally {
        await prisma.agentExecutionReport.deleteMany({
          where: { id: reportId, tenantId },
        })
        await prisma.agentExecution.deleteMany({
          where: { id: { in: ids }, tenantId },
        })
      }
    })
    it('executes an aggregate query plan without returning execution records', async () => {
      const sql = buildAiUsageQuery(tenantId, query, 'model')
      const { Prisma } = await import('../../../db/generated/prisma/client.js')
      const plan = await prisma.$queryRaw(
        Prisma.sql`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`
      )
      expect(Array.isArray(plan)).toBe(true)
    })
  }
)
