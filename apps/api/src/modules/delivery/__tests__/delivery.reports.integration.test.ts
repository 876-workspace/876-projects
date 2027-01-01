import { createIssueFixture } from '../../../test/issue-fixture.js'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import {
  updateExecutionIfStatus,
  withRunCompletionWrite,
} from '../delivery.repository.js'
import { completeRun } from '../delivery.service.js'
import { resolveTrackingHealth } from '../delivery.completion.js'
import { buildRunPolicySnapshot } from '../delivery.policy-snapshot.js'
import {
  acceptExecution,
  createCheck,
  updateCheck,
} from '../delivery.execution-service.js'
import {
  createExecutionReport,
  finalizeExecutionReport,
  retrieveExecutionReport,
  listExecutionReports,
  withDocumentationSection,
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
      await createIssueFixture({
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
      await prisma.run.create({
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
      await prisma.harnessSession.create({
        data: {
          id: 'delivery_db_test_session',
          tenantId,
          projectId: 'delivery_db_test_project',
          status: 'active',
          startedAt: stamp,
          lastSeenAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.execution.create({
        data: {
          id: executionId,
          tenantId,
          runId,
          role: 'implementer',
          harnessSessionId: 'delivery_db_test_session',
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
    it('keeps one report and one notice for one final report filed three times at once', async () => {
      for (const [id, parentExecutionId] of [
        ['delivery_db_parent', null],
        ['delivery_db_child', 'delivery_db_parent'],
      ] as const)
        await prisma.execution.create({
          data: {
            id,
            tenantId,
            runId,
            role: 'implementer',
            parentExecutionId,
            createdAt: stamp,
            updatedAt: stamp,
          },
        })
      const file = (sourceRef: string, bodyMarkdown: string) =>
        createExecutionReport(organizationId, 'delivery_db_child', {
          status: 'final',
          result: 'completed',
          summary: 'Done',
          bodyMarkdown,
          sourceRef,
        })
      const results = await Promise.all(
        ['a', 'b', 'c'].map((ref) => file(ref, 'Same'))
      )
      expect(new Set(results.map((result) => result.data?.id)).size).toBe(1)
      const where = { tenantId, executionId: 'delivery_db_child' }
      const notices = () =>
        prisma.executionNotice.findMany({
          where: { tenantId, subjectExecutionId: 'delivery_db_child' },
          orderBy: { id: 'asc' },
        })
      expect(await prisma.executionReport.count({ where })).toBe(1)
      expect(await notices()).toHaveLength(1)

      await file('d', 'Changed')
      expect(
        (
          await prisma.executionReport.findMany({
            where,
            orderBy: { sequence: 'asc' },
          })
        ).map((row) => row.status)
      ).toEqual(['superseded', 'final'])
      const after = await notices()
      expect(after).toHaveLength(2)
      expect(after[1]!.summary).toContain('updated its final report')
    })
    it('backfills reports idempotently and snapshots executions independently of reports', async () => {
      await prisma.execution.update({
        where: { id: executionId },
        data: {
          reportMarkdown: 'Historical report',
          reportResult: null,
          modelKey: 'gpt-6-sol',
          routeKey: 'openrouter',
          modelProviderKey: null,
          gatewayProviderKey: null,
        },
      })
      await prisma.execution.create({
        data: {
          id: 'delivery_db_no_report',
          tenantId,
          runId,
          role: 'implementer',
          modelKey: 'gpt-6-sol',
          routeKey: 'openrouter',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.execution.create({
        data: {
          id: 'delivery_db_existing_report',
          tenantId,
          runId,
          role: 'reviewer',
          modelKey: 'removed-model',
          modelProviderKey: 'historical-vendor',
          harnessKey: 'removed-harness',
          routeKey: 'removed-route',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.executionReport.create({
        data: {
          id: 'delivery_db_existing_report_id',
          tenantId,
          executionId: 'delivery_db_existing_report',
          sequence: 1,
          kind: 'review',
          status: 'final',
          title: 'Existing',
          bodyMarkdown: 'Keep this',
          submittedAt: stamp,
          finalizedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const execute = promisify(execFile)
      const env = {
        ...process.env,
        PROJECTS_DIRECT_DATABASE_URL: process.env.PROJECTS_DATABASE_URL,
      }
      const dry = await execute(
        'pnpm',
        [
          'exec',
          'tsx',
          '-C',
          'react-server',
          '-C',
          'projects-source',
          'src/scripts/backfill-execution-reports.ts',
        ],
        { env }
      )
      expect(dry.stdout).toContain('Reports that would migrate: 1')
      expect(
        await prisma.executionReport.count({ where: { executionId } })
      ).toBe(0)
      for (let attempt = 0; attempt < 2; attempt++) {
        await execute(
          'pnpm',
          [
            'exec',
            'tsx',
            '-C',
            'react-server',
            '-C',
            'projects-source',
            'src/scripts/backfill-execution-reports.ts',
            '--apply',
          ],
          { env }
        )
      }
      const report = await prisma.executionReport.findFirstOrThrow({
        where: { executionId },
      })
      expect(report).toMatchObject({
        sequence: 1,
        status: 'final',
        result: null,
        bodyMarkdown: 'Historical report',
      })
      expect(
        await prisma.executionReport.count({ where: { executionId } })
      ).toBe(1)
      for (const id of [executionId, 'delivery_db_no_report']) {
        expect(
          await prisma.execution.findUniqueOrThrow({ where: { id } })
        ).toMatchObject({
          modelProviderKey: 'openai',
          gatewayProviderKey: 'openrouter',
        })
      }
      expect(
        await prisma.execution.findUniqueOrThrow({
          where: { id: 'delivery_db_existing_report' },
        })
      ).toMatchObject({
        modelProviderKey: 'historical-vendor',
        gatewayProviderKey: null,
      })
    }, 30000)

    beforeEach(async () => {
      await prisma.deliveryEvent.deleteMany({ where: { tenantId } })
      await prisma.executionReport.deleteMany({ where: { tenantId } })
      await prisma.verification.deleteMany({ where: { tenantId } })
      await prisma.issueAcceptanceCriterion.deleteMany({ where: { tenantId } })
      await prisma.execution.deleteMany({
        where: { tenantId, id: { not: executionId } },
      })
      await prisma.brief.deleteMany({ where: { tenantId } })
      await prisma.harnessSession.update({
        where: { id: 'delivery_db_test_session' },
        data: {
          status: 'active',
          projectId: 'delivery_db_test_project',
          lastSeenAt: stamp,
          metadata: {
            presenceMode: 'process-lease',
            leaseExecutionId: executionId,
            leaseObservedAt: Math.floor(Date.now() / 1000),
          },
        },
      })
      await prisma.run.update({
        where: { id: runId },
        data: {
          status: 'implementing',
          strategy: 'direct',
          completedAt: null,
          result: null,
          completionSummary: null,
          trackingPolicySnapshot: null,
        },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: {
          harnessSessionId: 'delivery_db_test_session',
          reportMarkdown: null,
          reportSummary: null,
          reportResult: null,
          status: 'running',
          startedAt: stamp,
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
          result: 'completed',
          sourceRef,
        })
      )
    }

    it('records handoff reports in Delivery storage only, creating zero Docs rows', async () => {
      const result = await createExecutionReport(
        organizationId,
        executionId,
        createExecutionReportBodySchema.parse({
          bodyMarkdown: 'Handoff narrative for the next assigning execution.',
          status: 'partial',
          kind: 'handoff',
          sourceRef: 'handoff-zero-docs-check',
        })
      )
      expect(result.error).toBeNull()
      const report = await prisma.executionReport.findUniqueOrThrow({
        where: { id: result.data!.id },
        select: { kind: true, tenantId: true, sourceRef: true },
      })
      expect(report.kind).toBe('handoff')
      expect(report.tenantId).toBe(tenantId)

      expect(await prisma.docsPage.count({ where: { tenantId } })).toBe(0)
      expect(await prisma.docsRevision.count({ where: { tenantId } })).toBe(0)
      expect(await prisma.docsSection.count({ where: { tenantId } })).toBe(0)
    })

    // Regression: PROJ-1553, only the daemon removed secrets from a report.
    it('stores a report and its projection without the keys in it, and takes a retry for the same one', async () => {
      const id = 'delivery_db_secrets'
      await prisma.execution.create({
        data: {
          id,
          tenantId,
          runId,
          role: 'implementer',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      // Built from parts, so that no scanner takes it for a real key.
      const key = ['xai', 'a1B2c3D4'.repeat(10)].join('-')
      const body = {
        status: 'final' as const,
        result: 'completed' as const,
        title: 'Report',
        summary: `Called with ${key}`,
        bodyMarkdown: `Merged 2953b028d76ed0c4f6c0093366fecc2fe97fef88 with ${key}.`,
        artifactMetadata: { log: [`key ${key}`] },
        sourceRef: 'delivery-db-secrets',
      }
      const first = await createExecutionReport(organizationId, id, body)
      expect(first.data).toMatchObject({
        summary: 'Called with [redacted]',
        bodyMarkdown: expect.stringContaining(
          'Merged 2953b028d76ed0c4f6c0093366fecc2fe97fef88 with [redacted].'
        ),
        artifactMetadata: { log: ['key [redacted]'] },
      })
      const again = await createExecutionReport(organizationId, id, body)
      expect(again.data?.id).toBe(first.data?.id)
      const stored = await prisma.execution.findUniqueOrThrow({
        where: { id },
        include: { reports: true },
      })
      expect(stored.reports).toHaveLength(1)
      expect(stored.reportMarkdown).toContain('[redacted]')
      expect(
        JSON.stringify(stored, (_, value) =>
          typeof value === 'bigint' ? String(value) : value
        )
      ).not.toContain(key)
    })

    it('submits the failed worker report while admitted and completes the run with the report gap closed', async () => {
      await prisma.run.update({
        where: { id: runId },
        data: {
          status: 'verifying',
          trackingPolicySnapshot: JSON.stringify(
            buildRunPolicySnapshot({
              trackingMode: 'standard',
              planPolicy: 'off',
              reportPolicy: 'all-executions',
              verificationPolicy: 'off',
              docsImpactPolicy: 'off',
              reconciliationPolicy: 'off',
              developmentLinkPolicy: 'off',
            })
          ),
        },
      })
      // Reports are claims from admitted executions: the final report is
      // submitted before terminalization, and the tracking gap is closed at
      // completion time rather than through a post-completion repair.
      const submitted = await createExecutionReport(
        organizationId,
        executionId,
        createExecutionReportBodySchema.parse({
          status: 'final',
          result: 'failed',
          bodyMarkdown: 'Work failed honestly.',
        })
      )
      expect(submitted.error).toBeNull()
      const tracked = await withRunCompletionWrite(
        tenantId,
        runId,
        async (store) => resolveTrackingHealth(await store.state())
      )
      expect(
        tracked?.requirements.find((item) => item.kind === 'report')?.state
      ).toBe('satisfied')
      await prisma.execution.update({
        where: { id: executionId },
        data: { status: 'failed' },
      })
      const completed = await completeRun(
        organizationId,
        runId,
        {
          result: 'failed',
          completionSummary: 'Worker failed; report recorded before repair.',
        },
        'user'
      )
      expect(completed.error).toBeNull()
      expect(completed.data?.status).toBe('completed')
      expect(completed.data?.result).toBe('failed')
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).status
      ).toBe('failed')
    })

    it('atomically records acceptance and completes its brief without overwriting actor history', async () => {
      await prisma.brief.create({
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
      await prisma.execution.update({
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
          await prisma.brief.findUniqueOrThrow({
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
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'verifying' },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: { status: 'completed' },
      })
      const [completion, check] = await Promise.all([
        completeRun(
          organizationId,
          runId,
          { result: 'completed', completionSummary: 'Verification completed' },
          'user'
        ),
        createCheck(organizationId, runId, {
          name: 'Concurrent check',
          kind: 'unit-test',
          status: 'pending',
        }),
      ])
      expect(completion.error).toBeNull()
      expect(completion.data?.status).toBe('completed')
      expect(check.error).toBeNull()
      if (check.data) {
        expect(check.data?.status).toBe('pending')
        const health = await withRunCompletionWrite(
          tenantId,
          runId,
          async (store) => resolveTrackingHealth(await store.state())
        )
        expect(
          health?.requirements.find((item) => item.kind === 'verification')
            ?.state
        ).toBe('pending')
        const repaired = await updateCheck(organizationId, check.data.id, {
          status: 'passed',
          summary: 'Follow-up verification passed.',
        })
        expect(repaired.error).toBeNull()
        expect(repaired.data?.status).toBe('passed')
        const after = await prisma.run.findUniqueOrThrow({
          where: { id: runId },
        })
        expect(after.status).toBe('completed')
        expect(Number(after.completedAt)).toBe(completion.data?.completedAt)
      }
    })

    it('allows only one conflicting execution transition to win', async () => {
      await prisma.execution.update({
        where: { id: executionId },
        data: { status: 'queued', startedAt: null, finishedAt: null },
      })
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
      const execution = await prisma.execution.findUniqueOrThrow({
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
      await prisma.execution.update({
        where: { id: executionId },
        data: { status: 'running', startedAt: null, finishedAt: null },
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
          await prisma.execution.findUniqueOrThrow({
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

    it('finishes only a running root after its Run completes', async () => {
      await prisma.execution.update({
        where: { id: executionId },
        data: { status: 'running', startedAt: stamp },
      })
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'completed', completedAt: stamp },
      })
      expect(
        await updateExecutionIfStatus(tenantId, executionId, 'running', {
          status: 'completed',
          rawModelIdentifier: 'changed',
          updatedAt: stamp,
        })
      ).toBeNull()
      const completed = await updateExecutionIfStatus(
        tenantId,
        executionId,
        'running',
        {
          status: 'completed',
          finishedAt: stamp,
          updatedAt: stamp,
        }
      )
      expect(completed).toMatchObject({
        status: 'completed',
        finishedAt: stamp,
      })
      expect(
        await updateExecutionIfStatus(tenantId, executionId, 'completed', {
          status: 'running',
          updatedAt: stamp,
        })
      ).toBeNull()
    })

    it('does not finish a child Execution after its Run completes', async () => {
      await prisma.execution.create({
        data: {
          id: 'delivery_db_test_parent',
          tenantId,
          runId,
          role: 'orchestrator',
          status: 'completed',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: {
          status: 'running',
          parentExecutionId: 'delivery_db_test_parent',
        },
      })
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'completed', completedAt: stamp },
      })
      expect(
        await updateExecutionIfStatus(tenantId, executionId, 'running', {
          status: 'completed',
          finishedAt: stamp,
          updatedAt: stamp,
        })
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
      expect(await prisma.executionReport.count({ where: { tenantId } })).toBe(
        8
      )
    })

    it('returns one report for simultaneous identical retries', async () => {
      const results = await Promise.all(
        Array.from({ length: 8 }, () =>
          submit('same:submission', 'Same report')
        )
      )
      expect(results.every((result) => result.error === null)).toBe(true)
      expect(new Set(results.map((result) => result.data?.id)).size).toBe(1)
      expect(await prisma.executionReport.count({ where: { tenantId } })).toBe(
        1
      )
    })

    it('preserves legacy Markdown and unknown result before projecting a new report', async () => {
      await prisma.execution.update({
        where: { id: executionId },
        data: { reportMarkdown: 'Historical', reportResult: null },
      })
      const result = await submit('new:final', 'New result')
      expect(result.data?.sequence).toBe(2)
      const historical = await prisma.executionReport.findFirst({
        where: { tenantId, sequence: 1 },
      })
      expect(historical).toMatchObject({
        bodyMarkdown: 'Historical',
        result: null,
      })
      const execution = await prisma.execution.findUniqueOrThrow({
        where: { id: executionId },
      })
      const expectedProjection = withDocumentationSection('New result', {
        pages: [],
        noImpact: [],
      })
      expect(result.data?.bodyMarkdown).toBe(expectedProjection)
      expect(execution.reportMarkdown).toBe(expectedProjection)
      // Report projection never transits the execution lifecycle: the
      // admitted baseline state persists unchanged.
      expect(execution.status).toBe('running')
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
      const newest = await submit('newer:final', 'Newest final')
      expect(newest.error).toBeNull()
      await finalizeExecutionReport(organizationId, partial.data.id, {
        result: 'completed',
        bodyMarkdown: 'Older final',
      })
      const expectedProjection = withDocumentationSection('Newest final', {
        pages: [],
        noImpact: [],
      })
      expect(newest.data?.bodyMarkdown).toBe(expectedProjection)
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).reportMarkdown
      ).toBe(expectedProjection)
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
