import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import {
  completeRun,
  retryIssueLifecycle,
  updateRun,
  createRun,
  retrieveRun,
} from '../delivery.service.js'
import { updateExecutionIfStatus } from '../delivery.repository.js'
import { withRunCompletionWrite } from '../delivery.finalization-repository.js'
import { listRunReadiness } from '../delivery.readiness-repository.js'
import { lifecycleDiagnostics } from '../delivery.recovery-repository.js'
import { getWorkStructurePreset } from '../../work-structure/presets.js'
import {
  decodeRunFinalizationSnapshot,
  runSchema,
} from '@876/projects/contracts'
import { z } from 'zod'
import { buildRunPolicySnapshot } from '../delivery.completion.js'
import { interruptAbandonedRuns } from '../delivery.recovery-service.js'
import {
  withRunTransaction,
  createNumberedRun,
  reopenCompletedRunForPlanImport,
} from '../delivery.repository.js'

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
      for (const state of getWorkStructurePreset('software-development')!
        .workflowStates)
        await prisma.workflowState.create({
          data: {
            ...state,
            id: `wfs_${state.key}_${suffix}`,
            tenantId,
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
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'FIN-1',
          title: 'Finalize delivery',
          status: 'in-progress',
          workflowStateId: `wfs_in-progress_${suffix}`,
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
    async function staleAttempt() {
      const old = timestamp - 90000n
      await prisma.run.update({
        where: { id: runId },
        data: { createdAt: old, updatedAt: old, status: 'implementing' },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: { startedAt: old, createdAt: old, updatedAt: old },
      })
    }
    async function admitRoot() {
      const id = `hses_${runId}`
      await prisma.harnessSession.create({
        data: {
          id,
          tenantId,
          projectId,
          harnessKey: 'codex',
          externalSessionId: runId,
          status: 'active',
          metadata: {
            leaseExecutionId: executionId,
            leaseObservedAt: Math.floor(Date.now() / 1000),
          },
          startedAt: timestamp,
          lastSeenAt: timestamp,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: {
          harnessSessionId: id,
          harnessKey: 'codex',
          lastServerActivityAt: BigInt(Math.floor(Date.now() / 1000)),
        },
      })
    }

    it('holds a Plan Run open for ready Briefs and active phases, and can finalize it again after reopening', async () => {
      const planId = `plan_${runId}`
      const phaseId = `phase_${runId}`
      const briefId = `brief_${runId}`
      await prisma.plan.create({
        data: {
          id: planId, tenantId, projectId, key: 'verification',
          title: 'Verification', kind: 'project', status: 'active',
          createdAt: timestamp, updatedAt: timestamp,
        },
      })
      await prisma.planPhase.create({
        data: {
          id: phaseId, tenantId, projectId, planId, number: 1,
          title: 'Verification', status: 'active',
          createdAt: timestamp, updatedAt: timestamp,
        },
      })
      await prisma.run.update({ where: { id: runId }, data: { planId } })
      await prisma.brief.create({
        data: {
          id: briefId, tenantId, phaseId, key: 'verify',
          title: 'Verify the application', bodyMarkdown: 'Verify discovery.',
          status: 'ready', scopePaths: [], forbiddenPaths: [],
          createdAt: timestamp, updatedAt: timestamp,
        },
      })
      const finish = (completionSummary: string) => completeRun(
        organizationId, runId,
        { result: 'completed', completionSummary },
        'usr_operator'
      )

      expect((await finish('Premature completion.')).error?.blockers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'briefs', ids: [briefId] }),
          expect.objectContaining({ kind: 'phases', ids: [phaseId] }),
        ])
      )
      expect((await prisma.run.findUniqueOrThrow({ where: { id: runId } })).status).toBe('verifying')

      await prisma.brief.update({ where: { id: briefId }, data: { status: 'completed' } })
      await prisma.planPhase.update({ where: { id: phaseId }, data: { status: 'canceled' } })
      expect((await finish('First completion.')).data?.status).toBe('completed')
      const closed = await prisma.run.findUniqueOrThrow({ where: { id: runId } })
      expect(await reopenCompletedRunForPlanImport(tenantId, closed, timestamp)).toBe(true)
      expect(await prisma.run.findUniqueOrThrow({ where: { id: runId } })).toMatchObject({
        status: 'implementing', result: null, completionSummary: null, completedAt: null,
      })
      expect((await prisma.plan.findUniqueOrThrow({ where: { id: planId } })).status).toBe('active')

      await prisma.run.update({ where: { id: runId }, data: { status: 'verifying' } })
      expect((await finish('Second completion.')).data?.status).toBe('completed')
      expect(await prisma.deliveryEvent.count({
        where: { tenantId, runId, eventType: 'delivery.finalized' },
      })).toBe(2)
      expect((await finish('Second completion.')).data?.completionSummary).toBe('Second completion.')
    })
    it.each(['todo', 'in-review'])(
      'starts implementation from %s using the real software preset',
      async (status) => {
        await admitRoot()
        const state = await prisma.workflowState.findFirstOrThrow({
          where: { tenantId, key: status },
        })
        await prisma.issue.update({
          where: { id: issueId },
          data: { status, workflowStateId: state.id },
        })
        await prisma.run.update({
          where: { id: runId },
          data: { status: 'ready' },
        })
        expect(
          (
            await updateRun(organizationId, runId, {
              status: 'implementing',
              executionId,
            })
          ).error
        ).toBeNull()
        expect(
          (await prisma.issue.findUniqueOrThrow({ where: { id: issueId } }))
            .status
        ).toBe(status === 'in-review' ? 'in-review' : 'in-progress')
      }
    )
    it('uses the lowest position for ambiguous started states and rejects a missing category', async () => {
      await admitRoot()
      await prisma.issue.update({
        where: { id: issueId },
        data: { status: 'todo' },
      })
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'ready' },
      })
      await prisma.workflowState.updateMany({
        where: { tenantId, key: 'in-progress' },
        data: { position: 20 },
      })
      await prisma.workflowState.updateMany({
        where: { tenantId, key: 'in-review' },
        data: { position: 10 },
      })
      expect(
        (
          await updateRun(organizationId, runId, {
            status: 'implementing',
            executionId,
          })
        ).error
      ).toBeNull()
      expect(
        (await prisma.issue.findUniqueOrThrow({ where: { id: issueId } }))
          .status
      ).toBe('in-review')
      await prisma.issue.update({
        where: { id: issueId },
        data: { status: 'todo' },
      })
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'ready' },
      })
      await prisma.workflowState.updateMany({
        where: { tenantId, category: 'started' },
        data: { archivedAt: timestamp },
      })
      expect(
        (
          await updateRun(organizationId, runId, {
            status: 'implementing',
            executionId,
          })
        ).error?.code
      ).toBe('projects/delivery-workflow-state-missing')
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).status
      ).toBe('ready')
    })
    it('uses explicit Delivery preference before position fallback', async () => {
      await admitRoot()
      const review = await prisma.workflowState.findFirstOrThrow({
        where: { tenantId, key: 'in-review' },
      })
      await prisma.projectDevelopmentPolicy.create({
        data: {
          id: `policy_${runId}`,
          tenantId,
          projectId,
          startedStateId: review.id,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      await prisma.issue.update({
        where: { id: issueId },
        data: { status: 'todo' },
      })
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'ready' },
      })
      expect(
        (
          await updateRun(organizationId, runId, {
            status: 'implementing',
            executionId,
          })
        ).error
      ).toBeNull()
      expect(
        (await prisma.issue.findUniqueOrThrow({ where: { id: issueId } }))
          .status
      ).toBe('in-review')
    })
    it('rejects AI interruption and AI waivers independently of MCP validation', async () => {
      expect(
        (
          await completeRun(organizationId, runId, {
            result: 'interrupted',
            completionSummary: summary,
            finalizingExecutionId: executionId,
          })
        ).error?.code
      ).toBe('projects/invalid-request')
      expect(
        (
          await completeRun(organizationId, runId, {
            result: 'completed',
            completionSummary: summary,
            finalizingExecutionId: executionId,
            waivers: [{ kind: 'criterion', id: 'criterion', reason: 'Skip' }],
          })
        ).error?.code
      ).toBe('projects/waiver-authorization-required')
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).status
      ).toBe('verifying')
    })
    it('persists advisory verification and versioned immutable evidence', async () => {
      await prisma.verification.create({
        data: {
          id: `check_${runId}`,
          tenantId,
          runId,
          name: 'Optional check',
          kind: 'test',
          status: 'failed',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      expect(
        (
          await completeRun(
            organizationId,
            runId,
            {
              result: 'completed',
              completionSummary: summary,
              taskResolutions: [{ taskId, status: 'completed' }],
            },
            'operator'
          )
        ).error
      ).toBeNull()
      const event = await prisma.deliveryEvent.findFirstOrThrow({
        where: { runId, eventType: 'delivery.finalized' },
      })
      const snapshot = decodeRunFinalizationSnapshot(event.metadata)
      expect(snapshot.snapshotVersion).toBe(1)
      expect(snapshot.verification.outcome).toBe('advisory-failed')
      expect(snapshot.run.finalization?.previousIssueState).toBe('in-progress')
      expect(snapshot.run.finalization?.finalIssueState).toBe('done')
      expect(
        runSchema
          .extend({ futureRequiredField: z.string() })
          .safeParse(snapshot.run).success
      ).toBe(false)
      expect(decodeRunFinalizationSnapshot(event.metadata)).toEqual(snapshot)
      expect(
        decodeRunFinalizationSnapshot({
          ...snapshot,
          futureResourceField: 'new live contract',
        })
      ).toEqual(snapshot)
    })
    it('records human waiver actor, reason and target in V1 evidence', async () => {
      await prisma.run.update({
        where: { id: runId },
        data: {
          trackingPolicySnapshot: JSON.stringify(
            buildRunPolicySnapshot({
              trackingMode: 'standard',
              planPolicy: 'off',
              reportPolicy: 'none',
              verificationPolicy: 'required',
            })
          ),
        },
      })
      const checkId = `check_${runId}`
      await prisma.verification.create({
        data: {
          id: checkId,
          tenantId,
          runId,
          name: 'Check',
          kind: 'test',
          status: 'pending',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      })
      expect(
        (
          await completeRun(
            organizationId,
            runId,
            {
              result: 'completed',
              completionSummary: summary,
              taskResolutions: [{ taskId, status: 'completed' }],
              waivers: [
                {
                  kind: 'verification',
                  id: checkId,
                  reason: 'Operator reviewed equivalent evidence',
                },
              ],
            },
            'operator'
          )
        ).error
      ).toBeNull()
      const event = await prisma.deliveryEvent.findFirstOrThrow({
        where: { runId, eventType: 'delivery.finalized' },
      })
      expect(
        decodeRunFinalizationSnapshot(event.metadata).waivers[0]
      ).toMatchObject({
        actorUserId: 'operator',
        id: checkId,
        runId,
        issueId,
        reason: 'Operator reviewed equivalent evidence',
      })
    })
    it('refuses supersession of fresh work without creating a successor', async () => {
      await admitRoot()
      expect(
        (
          await createRun(organizationId, issueId, {
            title: 'Successor',
            supersedesRunId: runId,
          })
        ).error?.code
      ).toBe('projects/completion-blocked')
      expect(await prisma.run.count({ where: { issueId } })).toBe(1)
    })
    it('allows exactly one concurrent atomic supersession', async () => {
      await staleAttempt()
      const results = await Promise.all(
        [1, 2].map((number) =>
          createRun(organizationId, issueId, {
            title: `Successor ${number}`,
            supersedesRunId: runId,
          })
        )
      )
      expect(results.filter((result) => result.error === null)).toHaveLength(1)
      expect(await prisma.run.count({ where: { issueId } })).toBe(2)
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).result
      ).toBe('interrupted')
    })
    it('keeps recovery off or dry-run free of lifecycle mutations', async () => {
      await staleAttempt()
      expect(await interruptAbandonedRuns(100, 'off')).toEqual({
        examined: 0,
        interrupted: 0,
        deferred: 0,
      })
      expect((await interruptAbandonedRuns(100, 'dry-run')).interrupted).toBe(0)
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).result
      ).toBeNull()
    })
    it('skips a candidate locked by another lifecycle writer', async () => {
      await staleAttempt()
      let release!: () => void
      let acquired!: () => void
      const ready = new Promise<void>((resolve) => {
        acquired = resolve
      })
      const held = withRunTransaction(tenantId, runId, async () => {
        acquired()
        await new Promise<void>((resolve) => {
          release = resolve
        })
      })
      await ready
      try {
        expect(
          (
            await completeRun(
              organizationId,
              runId,
              { result: 'interrupted', completionSummary: 'TTL elapsed' },
              null,
              true
            )
          ).error?.code
        ).toBe('projects/completion-blocked')
        expect(
          (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).result
        ).toBeNull()
      } finally {
        release()
        await held
      }
    })
    it('rolls back successor insert and predecessor finalization together', async () => {
      await staleAttempt()
      await expect(
        withRunTransaction(tenantId, runId, async (transaction) => {
          const row = await transaction.run.findUniqueOrThrow({
            where: { id: runId },
          })
          const { number, ...input } = row
          expect(number).toBe(1)
          const successor = await createNumberedRun(
            { ...input, id: `${runId}_successor`, title: 'Successor' },
            transaction
          )
          expect(
            (
              await completeRun(
                organizationId,
                runId,
                {
                  result: 'interrupted',
                  supersededByRunId: successor.id,
                  completionSummary: 'Superseded',
                },
                null,
                true,
                transaction
              )
            ).error
          ).toBeNull()
          throw new Error('failure before commit')
        })
      ).rejects.toThrow('failure before commit')
      expect(await prisma.run.count({ where: { issueId } })).toBe(1)
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).result
      ).toBeNull()
      expect(
        await prisma.deliveryEvent.count({
          where: { runId, eventType: 'delivery.finalized' },
        })
      ).toBe(0)
    })
    it.each(['fresh-runtime', 'declared-wait'])(
      'rechecks %s before recovery writes',
      async (condition) => {
        await staleAttempt()
        if (condition === 'fresh-runtime') await admitRoot()
        else
          await prisma.run.update({
            where: { id: runId },
            data: {
              waitReason: 'Dependency',
              waitExpectedUntil: timestamp + 3600n,
            },
          })
        expect(
          (
            await completeRun(
              organizationId,
              runId,
              { result: 'interrupted', completionSummary: 'TTL elapsed' },
              null,
              true
            )
          ).error?.code
        ).toBe('projects/completion-blocked')
        expect(
          (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).result
        ).toBeNull()
      }
    )
    it('does not enter implementation before a root is admitted', async () => {
      await prisma.execution.delete({ where: { id: executionId } })
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'ready' },
      })
      expect(
        (await updateRun(organizationId, runId, { status: 'implementing' }))
          .error?.code
      ).toBe('projects/execution-required')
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
      ).toBe('in-progress')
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
      await prisma.run.update({
        where: { id: runId },
        data: {
          trackingPolicySnapshot: JSON.stringify({
            trackingMode: 'standard',
            planPolicy: 'off',
            reportPolicy: 'none',
            verificationPolicy: 'required',
            docsImpactPolicy: 'off',
            reconciliationPolicy: 'off',
            developmentLinkPolicy: 'off',
          }),
        },
      })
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
        data: { createdAt: timestamp, updatedAt: old, startedAt: old },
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
        data: { createdAt: old, startedAt: timestamp },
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
      ).toBe('in-progress')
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
      await prisma.workflowState.updateMany({
        where: { tenantId, category: 'completed' },
        data: { archivedAt: timestamp },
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
      const original = await prisma.deliveryEvent.findFirstOrThrow({
        where: { tenantId, runId, eventType: 'delivery.finalized' },
      })
      expect(
        decodeRunFinalizationSnapshot(original.metadata).run.finalization
          ?.previousIssueState
      ).toBe('in-progress')
      await prisma.workflowState.updateMany({
        where: { tenantId, category: 'completed' },
        data: { archivedAt: null },
      })
      expect(
        (await retryIssueLifecycle(organizationId, runId, 'operator')).error
      ).toBeNull()
      expect(
        (await prisma.issue.findUniqueOrThrow({ where: { id: issueId } }))
          .status
      ).toBe('done')
      expect(
        (
          await prisma.deliveryEvent.findUniqueOrThrow({
            where: { id: original.id },
          })
        ).metadata
      ).toEqual(original.metadata)
      const updated = await retrieveRun(organizationId, runId)
      expect(updated.data?.finalization?.issueLifecycle).toBe('blocked')
      expect(updated.data?.issueLifecycleResolution).toMatchObject({
        state: 'completed',
        resolvedByUserId: 'operator',
      })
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
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).status
      ).toBe('completed')
    })

    it('reconciles stale Tasks, root, Issue, report and outbox in one finalization without Git artifacts', async () => {
      await prisma.executionRuntimeBinding.create({
        data: {
          tenantId,
          executionId,
          authority: 'projects',
          provider: '876-daemon',
          runtimeStatus: 'connected',
          runtimeUpdatedAt: timestamp,
        },
      })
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
        await prisma.executionRuntimeBinding.findUnique({ where: { executionId } })
      ).toMatchObject({ runtimeStatus: 'exited' })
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
        data: { status: 'in-progress', completedAt: null },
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
      ).toBe('in-progress')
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
        ).toBe('in-progress')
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
            verificationSnapshot: {
              policy: 'recommended',
              outcome: 'not-run',
              checks: [],
            },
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
