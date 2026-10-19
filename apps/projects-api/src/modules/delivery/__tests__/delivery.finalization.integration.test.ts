import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import {
  completeRun,
  retryIssueLifecycle,
  updateRun,
} from '../delivery.service.js'
import { updateExecutionIfStatus } from '../delivery.repository.js'
import { renewPresence } from '../../harness-sessions/harness-session.repository.js'
import { withRunCompletionWrite } from '../delivery.finalization-repository.js'
import { listRunReadiness } from '../delivery.readiness-repository.js'
import { lifecycleDiagnostics } from '../delivery.recovery-repository.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'atomic Delivery finalization',
  () => {
    let tenantId: string,
      organizationId: string,
      projectId: string,
      issueId: string,
      runId: string,
      executionId: string,
      taskId: string
    const timestamp = BigInt(Math.floor(Date.now() / 1000))
    beforeEach(async () => {
      const suffix = randomUUID()
      tenantId = `prjten_${suffix}`
      organizationId = `finalization-org-${suffix}`
      projectId = `prj_${suffix}`
      issueId = `iss_${suffix}`
      runId = `imprun_${suffix}`
      executionId = `agex_${suffix}`
      taskId = `rtsk_${suffix}`
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'FIN',
          slug: suffix,
          name: 'Finalization',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      for (const [key, category] of [
        ['working', 'started'],
        ['done', 'completed'],
      ])
        await prisma.workflowState.create({
          data: {
            id: `wfs_${key}_${suffix}`,
            tenantId,
            key: key!,
            category: category!,
            name: key!,
            color: '#2563eb',
            isDefault: key === 'working',
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        })
      await prisma.workItemType.create({
        data: {
          id: `wit_${suffix}`,
          tenantId,
          key: 'task',
          name: 'Task',
          iconKey: 'check-square',
          color: '#2563eb',
          hierarchyLevel: 1,
          isDefault: true,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.issue.create({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'FIN-1',
          title: 'Finalize delivery',
          status: 'working',
          workflowStateId: `wfs_working_${suffix}`,
          typeKey: 'task',
          workItemTypeId: `wit_${suffix}`,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          title: 'Implementation',
          status: 'verifying',
          targets: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.execution.create({
        data: {
          id: executionId,
          tenantId,
          runId,
          role: 'implementer',
          status: 'running',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.runTask.create({
        data: {
          id: taskId,
          tenantId,
          projectId,
          issueId,
          title: 'Register application',
          status: 'pending',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.runTaskAttempt.create({
        data: {
          id: `attempt_${suffix}`,
          tenantId,
          runId,
          taskId,
          status: 'pending',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
    })
    afterEach(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)
    const summary =
      'Registered the application and independently verified discovery.'
    it('does not enter implementation before a root is admitted', async () => {
      await prisma.execution.delete({ where: { id: executionId } })
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'ready' },
      })
      expect(
        (await updateRun(organizationId, runId, { status: 'implementing' }))
          .error?.code
      ).toBe('projects/admission-required')
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).status
      ).toBe('ready')
    })

    it('reopens a completed Issue when an admitted new attempt starts implementation', async () => {
      const sessionId = `hses_${runId}`
      await prisma.issue.update({
        where: { id: issueId },
        data: {
          status: 'done',
          completedAt: timestamp,
          workflowStateId: `wfs_done_${tenantId.slice('prjten_'.length)}`,
        },
      })
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'ready' },
      })
      await prisma.harnessSession.create({
        data: {
          id: sessionId,
          tenantId,
          projectId,
          harnessKey: 'codex',
          externalSessionId: 'native-test',
          status: 'active',
          metadata: {
            leaseExecutionId: executionId,
            leaseObservedAt: Number(timestamp),
          },
          startedAt: timestamp,
          lastSeenAt: timestamp,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: { harnessSessionId: sessionId, harnessKey: 'codex' },
      })
      const result = await updateRun(organizationId, runId, {
        status: 'implementing',
        executionId,
      })
      expect(result.error).toBeNull()
      expect(
        (await prisma.issue.findUniqueOrThrow({ where: { id: issueId } }))
          .status
      ).toBe('working')
      expect(
        (await prisma.issue.findUniqueOrThrow({ where: { id: issueId } }))
          .completedAt
      ).toBeNull()
      expect(
        await prisma.issueEvent.count({
          where: { tenantId, issueId, type: 'reopened' },
        })
      ).toBe(1)
    })
    it('admits only one root takeover and preserves predecessor outcome history', async () => {
      const successor = `${executionId}_successor`
      await prisma.execution.create({
        data: {
          id: successor,
          tenantId,
          runId,
          role: 'implementer',
          status: 'queued',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      expect(
        await updateExecutionIfStatus(tenantId, successor, 'queued', {
          status: 'running',
          updatedAt: timestamp,
        })
      ).toBeNull()
      await prisma.execution.update({
        where: { id: executionId },
        data: { createdAt: timestamp - 100n, startedAt: timestamp - 100n },
      })
      expect(
        await updateExecutionIfStatus(tenantId, successor, 'queued', {
          status: 'running',
          updatedAt: timestamp,
        })
      ).toMatchObject({ status: 'running' })
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).status
      ).toBe('interrupted')
      expect(
        await prisma.execution.count({
          where: {
            tenantId,
            runId,
            parentExecutionId: null,
            status: 'running',
          },
        })
      ).toBe(1)
    })
    it('records explicit supersession without reopening terminal history', async () => {
      const successor = `${runId}_successor`
      await prisma.run.create({
        data: {
          id: successor,
          tenantId,
          projectId,
          issueId,
          number: 2,
          title: 'Follow-up',
          targets: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: { createdAt: timestamp - 100n, startedAt: timestamp - 100n },
      })
      await prisma.run.update({
        where: { id: runId },
        data: { createdAt: timestamp - 100n },
      })
      const result = await completeRun(
        organizationId,
        runId,
        {
          result: 'interrupted',
          supersededByRunId: successor,
          completionSummary: 'Superseded by a new authorized attempt.',
        },
        'operator'
      )
      expect(result.error).toBeNull()
      expect(result.data?.finalization?.supersededByRunId).toBe(successor)
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: successor } }))
          .status
      ).toBe('proposed')
    })
    it('serializes a worker completion racing the root finalizer', async () => {
      const child = `${executionId}_child`
      await prisma.execution.create({
        data: {
          id: child,
          tenantId,
          runId,
          parentExecutionId: executionId,
          role: 'verifier',
          status: 'running',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      const input = {
        result: 'completed' as const,
        completionSummary: summary,
        taskResolutions: [{ taskId, status: 'completed' as const }],
      }
      const [outcome] = await Promise.all([
        completeRun(organizationId, runId, input, 'operator'),
        updateExecutionIfStatus(tenantId, child, 'running', {
          status: 'completed',
          finishedAt: timestamp,
          updatedAt: timestamp,
        }),
      ])
      if (outcome.error)
        expect(
          (await completeRun(organizationId, runId, input, 'operator')).error
        ).toBeNull()
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).result
      ).toBe('completed')
      expect(
        await prisma.execution.count({
          where: { tenantId, runId, status: 'running' },
        })
      ).toBe(0)
    })
    it('rejects unknown Task IDs and verification failure without partial reconciliation', async () => {
      const unknown = await completeRun(
        organizationId,
        runId,
        {
          result: 'completed',
          completionSummary: summary,
          taskResolutions: [{ taskId: 'unknown', status: 'completed' }],
        },
        'operator'
      )
      expect(unknown.error?.code).toBe('projects/invalid-request')
      await prisma.verification.create({
        data: {
          id: `${runId}_check`,
          tenantId,
          runId,
          name: 'Discovery',
          kind: 'test',
          status: 'failed',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      const blocked = await completeRun(
        organizationId,
        runId,
        {
          result: 'completed',
          completionSummary: summary,
          taskResolutions: [{ taskId, status: 'completed' }],
        },
        'operator'
      )
      expect(blocked.error?.blockers).toContainEqual(
        expect.objectContaining({ kind: 'checks' })
      )
      expect(
        (await prisma.runTask.findUniqueOrThrow({ where: { id: taskId } }))
          .status
      ).toBe('pending')
    })

    it('rejects an active child without persisting the requested Task resolutions', async () => {
      await prisma.execution.create({
        data: {
          id: `${executionId}_child`,
          tenantId,
          runId,
          parentExecutionId: executionId,
          role: 'verifier',
          status: 'running',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      const result = await completeRun(
        organizationId,
        runId,
        {
          result: 'completed',
          completionSummary: summary,
          taskResolutions: [{ taskId, status: 'completed' }],
        },
        'operator'
      )
      expect(result.error?.blockers).toContainEqual(
        expect.objectContaining({ kind: 'executions' })
      )
      expect(
        (await prisma.runTask.findUniqueOrThrow({ where: { id: taskId } }))
          .status
      ).toBe('pending')
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).status
      ).toBe('verifying')
    })
    it('interrupts an abandoned attempt honestly and fences a recent takeover', async () => {
      const old = timestamp - 86401n
      await prisma.run.update({
        where: { id: runId },
        data: { createdAt: old, updatedAt: old },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: { createdAt: old, updatedAt: old, startedAt: timestamp },
      })
      const input = {
        result: 'interrupted' as const,
        completionSummary: 'No trustworthy outcome was recorded.',
      }
      expect(
        (await completeRun(organizationId, runId, input, null, true)).error
          ?.code
      ).toBe('projects/completion-blocked')
      await prisma.execution.update({
        where: { id: executionId },
        data: { startedAt: old },
      })
      const result = await completeRun(organizationId, runId, input, null, true)
      expect(result.error).toBeNull()
      expect(result.data?.result).toBe('interrupted')
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).status
      ).toBe('interrupted')
      expect(
        (await prisma.issue.findUniqueOrThrow({ where: { id: issueId } }))
          .status
      ).toBe('working')
    })
    it('keeps ready abandoned work for operator finalization instead of interrupting it', async () => {
      const old = timestamp - 86401n
      await prisma.run.update({
        where: { id: runId },
        data: { createdAt: old, updatedAt: old },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: { createdAt: old, updatedAt: old, startedAt: old },
      })
      await prisma.runTaskAttempt.updateMany({
        where: { runId },
        data: { status: 'completed' },
      })
      const result = await completeRun(
        organizationId,
        runId,
        { result: 'interrupted', completionSummary: 'No outcome recorded.' },
        null,
        true
      )
      expect(result.error?.code).toBe('projects/completion-blocked')
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).status
      ).toBe('verifying')
    })
    it('records a workflow-blocked split and retries only the Issue transition', async () => {
      await prisma.workflowState.create({
        data: {
          id: `${runId}_ambiguous`,
          tenantId,
          key: 'approved',
          name: 'Approved',
          category: 'completed',
          color: '#2563eb',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      const result = await completeRun(
        organizationId,
        runId,
        {
          result: 'completed',
          completionSummary: summary,
          taskResolutions: [{ taskId, status: 'completed' }],
        },
        'operator'
      )
      expect(result.error).toBeNull()
      expect(result.data?.finalization?.issueLifecycle).toBe('blocked')
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).status
      ).toBe('completed')
      await prisma.workflowState.delete({ where: { id: `${runId}_ambiguous` } })
      expect(
        (await retryIssueLifecycle(organizationId, runId, 'operator')).error
      ).toBeNull()
      expect(
        (await prisma.issue.findUniqueOrThrow({ where: { id: issueId } }))
          .status
      ).toBe('done')
      expect(await prisma.executionReport.count({ where: { tenantId } })).toBe(
        1
      )
    })
    it('rejects a late heartbeat after finalization without reviving Live', async () => {
      const sessionId = `hses_${runId}`
      await prisma.harnessSession.create({
        data: {
          id: sessionId,
          tenantId,
          projectId,
          harnessKey: 'codex',
          status: 'active',
          metadata: {
            leaseTokenHash: 'fixture-token',
            leaseExecutionId: executionId,
            leaseObservedAt: Number(timestamp - 100n),
          },
          startedAt: timestamp - 100n,
          lastSeenAt: timestamp - 100n,
          createdAt: timestamp - 100n,
          updatedAt: timestamp - 100n,
        },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: { harnessSessionId: sessionId },
      })
      expect(
        (
          await completeRun(
            organizationId,
            runId,
            {
              result: 'partial',
              completionSummary: 'Discovery remains unverified.',
            },
            'operator'
          )
        ).error
      ).toBeNull()
      expect(
        await renewPresence(tenantId, sessionId, 'fixture-token', timestamp)
      ).toBe(0)
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).status
      ).toBe('completed')
    })

    it('reconciles stale Tasks, root, Issue, report and outbox in one finalization without Git artifacts', async () => {
      expect((await listRunReadiness(tenantId, [runId])).get(runId)).toBe(
        'not-ready'
      )
      const result = await completeRun(
        organizationId,
        runId,
        {
          result: 'completed',
          completionSummary: summary,
          taskResolutions: [{ taskId, status: 'completed' }],
        },
        'operator'
      )
      expect(result.error).toBeNull()
      expect(result.data?.finalization?.issueLifecycle).toBe('completed')
      expect(
        await prisma.execution.findUnique({ where: { id: executionId } })
      ).toMatchObject({ status: 'completed' })
      expect(
        await prisma.issue.findUnique({ where: { id: issueId } })
      ).toMatchObject({ status: 'done' })
      expect(
        await prisma.runTask.findUnique({ where: { id: taskId } })
      ).toMatchObject({ status: 'completed' })
      expect(
        await prisma.executionReport.count({
          where: { tenantId, executionId, status: 'final' },
        })
      ).toBe(1)
      const health = await lifecycleDiagnostics(tenantId, Number(timestamp))
      expect(health.terminalRunWithRunningRoot).toBe(0)
      expect(health.successfulRunWithUnresolvedTasks).toBe(0)
      const replay = await completeRun(
        organizationId,
        runId,
        { result: 'completed', completionSummary: summary },
        'operator'
      )
      expect(replay.data?.finalization?.idempotentReplay).toBe(true)
      expect(
        await prisma.executionReport.count({ where: { tenantId, executionId } })
      ).toBe(1)
    })
    it('returns the original snapshot after the Issue reopens and rejects conflicting replay', async () => {
      const first = await completeRun(
        organizationId,
        runId,
        {
          result: 'completed',
          completionSummary: summary,
          taskResolutions: [{ taskId, status: 'completed' }],
        },
        'operator'
      )
      expect(first.error).toBeNull()
      await prisma.issue.update({
        where: { id: issueId },
        data: { status: 'working', completedAt: null },
      })
      const replay = await completeRun(
        organizationId,
        runId,
        { result: 'completed', completionSummary: summary },
        'operator'
      )
      expect(replay.data?.finalization).toEqual({
        ...first.data!.finalization,
        idempotentReplay: true,
      })
      expect(
        (await prisma.issue.findUniqueOrThrow({ where: { id: issueId } }))
          .status
      ).toBe('working')
      expect(
        (
          await completeRun(
            organizationId,
            runId,
            { result: 'failed', completionSummary: 'Conflicting outcome.' },
            'operator'
          )
        ).error?.code
      ).toBe('projects/run-immutable')
    })
    it.each(['partial', 'blocked', 'failed', 'canceled'] as const)(
      'records %s with unresolved work and leaves the Issue active',
      async (result) => {
        const response = await completeRun(
          organizationId,
          runId,
          {
            result,
            completionSummary: 'Application registration remains unverified.',
          },
          'operator'
        )
        expect(response.error).toBeNull()
        expect(
          (await prisma.issue.findUniqueOrThrow({ where: { id: issueId } }))
            .status
        ).toBe('working')
        expect(
          (
            await prisma.execution.findUniqueOrThrow({
              where: { id: executionId },
            })
          ).status
        ).toBe(
          result === 'failed' || result === 'canceled' ? result : 'completed'
        )
        expect(
          (await prisma.runTask.findUniqueOrThrow({ where: { id: taskId } }))
            .status
        ).toBe('pending')
      }
    )
    it('rolls back all lifecycle writes if the transaction fails before commit', async () => {
      await expect(
        withRunCompletionWrite(tenantId, runId, async (store) => {
          await store.complete(timestamp, {
            result: 'partial',
            completionSummary: 'Transaction failure fixture.',
          })
          throw new Error('Crash before commit')
        })
      ).rejects.toThrow('Crash before commit')
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).status
      ).toBe('verifying')
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).status
      ).toBe('running')
      expect(await prisma.executionReport.count({ where: { tenantId } })).toBe(
        0
      )
      expect(await prisma.deliveryEvent.count({ where: { tenantId } })).toBe(0)
    })
    it('serializes concurrent finalizers without duplicate reports or lifecycle events', async () => {
      const input = {
        result: 'completed' as const,
        completionSummary: summary,
        taskResolutions: [{ taskId, status: 'completed' as const }],
      }
      const outcomes = await Promise.all([
        completeRun(organizationId, runId, input, 'operator'),
        completeRun(organizationId, runId, input, 'operator'),
      ])
      expect(outcomes.map((outcome) => outcome.error)).toEqual([null, null])
      expect(
        outcomes.filter(
          (outcome) => outcome.data?.finalization?.idempotentReplay
        )
      ).toHaveLength(1)
      expect(await prisma.executionReport.count({ where: { tenantId } })).toBe(
        1
      )
    })
  }
)
