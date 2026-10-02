import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { updateExecutionIfStatus } from '../delivery.repository.js'
import { completeRun } from '../delivery.service.js'
import { acceptExecution, createCheck } from '../delivery.execution-service.js'
import {
  createExecutionReport,
  finalizeExecutionReport,
  retrieveExecutionReport,
  listExecutionReports,
} from '../delivery.report-service.js'
import {
  createExecutionReportBodySchema,
  listExecutionReportsQuerySchema,
} from '../delivery.schemas.js'

const stamp = 1700000000n
const tenantId = 'delivery_db_test_tenant'
const organizationId = 'delivery_db_test_org'
const executionId = 'delivery_db_test_execution'
const runId = 'delivery_db_test_run'

// The regular unit suite uses a closed-port client and never dials this DB.
// This suite is enabled only by the guarded, isolated-DB Vitest configuration.
describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'report database integrity',
  () => {
    beforeAll(async () => {
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: 'delivery_db_test_project',
          tenantId,
          name: 'Test',
          key: 'DBTEST',
          slug: 'dbtest',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.issue.create({
        data: {
          id: 'delivery_db_test_issue',
          tenantId,
          projectId: 'delivery_db_test_project',
          number: 1,
          identifier: 'DBTEST-1',
          title: 'Test',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.implementationRun.create({
        data: {
          id: runId,
          tenantId,
          projectId: 'delivery_db_test_project',
          issueId: 'delivery_db_test_issue',
          number: 1,
          title: 'Test',
          status: 'implementing',
          targets: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.agentExecution.create({
        data: {
          id: executionId,
          tenantId,
          runId,
          role: 'implementer',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.tenant.create({
        data: {
          id: 'delivery_db_other_tenant',
          organizationId: 'delivery_db_other_org',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    })
    beforeEach(async () => {
      await prisma.agentExecutionReport.deleteMany({ where: { tenantId } })
      await prisma.verificationCheck.deleteMany({ where: { tenantId } })
      await prisma.issueAcceptanceCriterion.deleteMany({ where: { tenantId } })
      await prisma.agentExecution.deleteMany({
        where: { tenantId, id: { not: executionId } },
      })
      await prisma.implementationBrief.deleteMany({ where: { tenantId } })
      await prisma.implementationRun.update({
        where: { id: runId },
        data: { status: 'implementing', strategy: 'direct', completedAt: null },
      })
      await prisma.agentExecution.update({
        where: { id: executionId },
        data: {
          reportMarkdown: null,
          reportSummary: null,
          reportOutcome: null,
          status: 'queued',
          startedAt: null,
          finishedAt: null,
          briefId: null,
          accepted: false,
          acceptedAt: null,
          acceptedByUserId: null,
          acceptedByExecutionId: null,
        },
      })
    })
    afterAll(async () => {
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantId, 'delivery_db_other_tenant'] } },
      })
      await disconnectDb()
    })

    function submit(sourceRef: string, bodyMarkdown = sourceRef) {
      return createExecutionReport(
        organizationId,
        executionId,
        createExecutionReportBodySchema.parse({
          bodyMarkdown,
          status: 'final',
          outcome: 'completed',
          sourceRef,
        })
      )
    }

    it('blocks completion without final evidence and completes a final failed worker', async () => {
      await prisma.implementationRun.update({
        where: { id: runId },
        data: { status: 'verifying' },
      })
      await prisma.agentExecution.update({
        where: { id: executionId },
        data: { status: 'failed' },
      })
      const blocked = await completeRun(organizationId, runId)
      expect(blocked.error?.blockers).toEqual([
        { kind: 'reports', ids: [executionId] },
      ])
      await createExecutionReport(
        organizationId,
        executionId,
        createExecutionReportBodySchema.parse({
          status: 'final',
          outcome: 'failed',
          bodyMarkdown: 'Work failed honestly.',
        })
      )
      const result = await completeRun(organizationId, runId)
      expect(result.error).toBeNull()
      expect(result.data?.status).toBe('completed')
      expect(
        (
          await prisma.agentExecution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).status
      ).toBe('failed')
    })

    it('atomically records acceptance and completes its brief without overwriting actor history', async () => {
      await prisma.implementationBrief.create({
        data: {
          id: 'acceptance_brief',
          tenantId,
          runId,
          key: 'accept',
          title: 'Accept',
          bodyMarkdown: 'Review',
          scopePaths: [],
          forbiddenPaths: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.agentExecution.update({
        where: { id: executionId },
        data: { briefId: 'acceptance_brief' },
      })
      const first = await acceptExecution(organizationId, executionId, {
        acceptedByUserId: 'user',
      })
      expect(first.data).toMatchObject({
        accepted: true,
        acceptedByUserId: 'user',
        acceptedByExecutionId: null,
      })
      expect(first.data?.acceptedAt).not.toBeNull()
      expect(
        (
          await prisma.implementationBrief.findUniqueOrThrow({
            where: { id: 'acceptance_brief' },
          })
        ).status
      ).toBe('completed')
      const retried = await acceptExecution(organizationId, executionId, {
        acceptedByUserId: 'other-user',
      })
      expect(retried.data).toEqual(first.data)
    })

    it('serializes new verification evidence with run completion', async () => {
      await submit('completion:final')
      await prisma.implementationRun.update({
        where: { id: runId },
        data: { status: 'verifying' },
      })
      await prisma.agentExecution.update({
        where: { id: executionId },
        data: { status: 'completed' },
      })
      const [completion, check] = await Promise.all([
        completeRun(organizationId, runId),
        createCheck(organizationId, runId, {
          name: 'Concurrent check',
          kind: 'unit-test',
          status: 'pending',
        }),
      ])
      expect((completion.data !== null) !== (check.data !== null)).toBe(true)
      if (completion.data) {
        expect(check.error?.code).toBe('projects/run-immutable')
        expect(
          await prisma.verificationCheck.count({ where: { tenantId } })
        ).toBe(0)
      } else {
        expect(completion.error?.blockers).toEqual([
          { kind: 'checks', ids: [check.data?.id] },
        ])
      }
    })

    it('allows only one conflicting execution transition to win', async () => {
      const results = await Promise.all([
        updateExecutionIfStatus(tenantId, executionId, 'queued', {
          status: 'running',
          startedAt: 10n,
          updatedAt: stamp,
        }),
        updateExecutionIfStatus(tenantId, executionId, 'queued', {
          status: 'killed',
          finishedAt: 20n,
          updatedAt: stamp,
        }),
      ])
      expect(results.filter((result) => result !== null)).toHaveLength(1)
      expect(results.filter((result) => result === null)).toHaveLength(1)
      const execution = await prisma.agentExecution.findUniqueOrThrow({
        where: { id: executionId },
      })
      if (execution.status === 'running') {
        expect(execution.startedAt).not.toBeNull()
        expect(execution.finishedAt).toBeNull()
      } else {
        expect(execution.status).toBe('killed')
        expect(execution.startedAt).toBeNull()
        expect(execution.finishedAt).not.toBeNull()
      }
    })

    it('fills a missing timestamp atomically even on same-status writes', async () => {
      await prisma.agentExecution.update({
        where: { id: executionId },
        data: { status: 'running' },
      })
      const results = await Promise.all([
        updateExecutionIfStatus(tenantId, executionId, 'running', {
          startedAt: 10n,
          updatedAt: stamp,
        }),
        updateExecutionIfStatus(tenantId, executionId, 'running', {
          startedAt: 20n,
          updatedAt: stamp,
        }),
      ])
      const successful = results.filter((row) => row !== null)
      expect(successful).toHaveLength(1)
      expect(
        (
          await prisma.agentExecution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).startedAt
      ).toBe(successful[0].startedAt)
      expect(
        await updateExecutionIfStatus(
          'foreign-tenant',
          executionId,
          'running',
          { status: 'failed', updatedAt: stamp }
        )
      ).toBeNull()
    })

    it('serializes simultaneous sequence allocation without duplicate reports', async () => {
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, n) => submit(`parallel:${n}`))
      )
      expect(results.every((result) => result.error === null)).toBe(true)
      expect(
        results
          .map((result) => result.data?.sequence)
          .sort((a, b) => Number(a) - Number(b))
      ).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
      expect(
        await prisma.agentExecutionReport.count({ where: { tenantId } })
      ).toBe(8)
    })

    it('returns one report for simultaneous identical retries', async () => {
      const results = await Promise.all(
        Array.from({ length: 8 }, () =>
          submit('same:submission', 'Same report')
        )
      )
      expect(results.every((result) => result.error === null)).toBe(true)
      expect(new Set(results.map((result) => result.data?.id)).size).toBe(1)
      expect(
        await prisma.agentExecutionReport.count({ where: { tenantId } })
      ).toBe(1)
    })

    it('preserves legacy Markdown and unknown outcome before projecting a new report', async () => {
      await prisma.agentExecution.update({
        where: { id: executionId },
        data: { reportMarkdown: 'Historical', reportOutcome: null },
      })
      const result = await submit('new:final', 'New result')
      expect(result.data?.sequence).toBe(2)
      const historical = await prisma.agentExecutionReport.findFirst({
        where: { tenantId, sequence: 1 },
      })
      expect(historical).toMatchObject({
        bodyMarkdown: 'Historical',
        outcome: null,
      })
      const execution = await prisma.agentExecution.findUniqueOrThrow({
        where: { id: executionId },
      })
      expect(execution.reportMarkdown).toBe('New result')
      expect(execution.status).toBe('queued')
    })

    it('does not let an older partial finalized later replace the latest-final projection', async () => {
      const partial = await createExecutionReport(
        organizationId,
        executionId,
        createExecutionReportBodySchema.parse({
          bodyMarkdown: 'Older progress',
        })
      )
      expect(partial.error).toBeNull()
      if (!partial.data) throw new Error('Missing partial report')
      await submit('newer:final', 'Newest final')
      await finalizeExecutionReport(organizationId, partial.data.id, {
        outcome: 'completed',
        bodyMarkdown: 'Older final',
      })
      expect(
        (
          await prisma.agentExecution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).reportMarkdown
      ).toBe('Newest final')
    })

    it('rejects cross-tenant retrieval and emits body-free paginated summaries', async () => {
      const report = await submit('tenant:report', 'Private body')
      if (!report.data) throw new Error('Missing final report')
      expect(
        (await retrieveExecutionReport('delivery_db_other_org', report.data.id))
          .error?.code
      ).toBe('projects/execution-report-not-found')
      const library = await listExecutionReports(
        organizationId,
        listExecutionReportsQuerySchema.parse({ limit: 1 })
      )
      expect(library.data?.items).toHaveLength(1)
      expect(library.data?.items[0]).not.toHaveProperty('bodyMarkdown')
      expect(library.data?.items[0]).toMatchObject({
        issueIdentifier: 'DBTEST-1',
        projectKey: 'DBTEST',
        runId,
      })
    })
  }
)
