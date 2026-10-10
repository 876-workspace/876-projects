import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../../../application.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as plans from '../delivery.plan-doc-service.js'
import * as runs from '../delivery.service.js'
import { updateDevelopmentPolicy } from '../delivery.policy-service.js'
import * as executions from '../delivery.execution-service.js'
import * as reports from '../delivery.report-service.js'
import * as phases from '../delivery.plan-service.js'
import * as tasks from '../../implementation-tasks/index.js'
import * as sessions from '../../harness-sessions/index.js'
import { getCompactRunContext } from '../delivery.context-service.js'
import { taskLifecycleTimestamps } from '../../implementation-tasks/implementation-task.lifecycle.js'

function data<T>(result: { data: T | null; error: unknown }): NonNullable<T> {
  expect(result.error).toBeNull()
  if (
    result.error !== null ||
    result.data === null ||
    result.data === undefined
  )
    throw new Error(JSON.stringify(result.error))
  return result.data
}

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'development foundation database invariants',
  () => {
    let tenantId: string,
      organizationId: string,
      projectId: string,
      issueId: string,
      runId: string
    const stamp = 1700000000n
    beforeEach(async () => {
      const suffix = randomUUID()
      tenantId = generateId('tenant')
      organizationId = `foundation-org-${suffix}`
      projectId = generateId('project')
      issueId = generateId('issue')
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
          id: projectId,
          tenantId,
          key: 'FOUND',
          slug: suffix,
          name: 'Foundation',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.issue.create({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'FOUND-1',
          title: 'Foundation',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      runId = data(
        await runs.createRun(organizationId, issueId, { title: 'Direct run' })
      ).run.id
      for (const status of ['planning', 'ready', 'implementing'] as const)
        data(await runs.updateRun(organizationId, runId, { status }))
    })
    afterEach(async () => {
      await prisma.harnessSession.deleteMany({ where: { tenantId } })
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)

    it('pins immutable plan body/title/summary/version and returns completed plans', async () => {
      const one = data(
        await plans.upsertPlan(organizationId, runId, {
          title: 'First',
          bodyMarkdown: 'Revision one',
          summary: 'First summary',
          sourceRef: 'plan',
        })
      )
      const run2 = data(
        await runs.createRun(organizationId, issueId, { title: 'Run two' })
      ).run.id
      const two = data(
        await plans.upsertPlan(organizationId, run2, {
          title: 'Second',
          bodyMarkdown: 'Revision two',
          summary: 'Second summary',
          expectedRevisionId: one.revisionId ?? '',
        })
      )
      expect(two.revisionId).not.toBe(one.revisionId)
      const historical = data(
        await plans.getPlan(organizationId, runId, { include_body: true })
      )
      expect(historical).toMatchObject({
        revisionId: one.revisionId,
        title: 'First',
        bodyMarkdown: 'Revision one',
        contentFormat: 'markdown',
        summary: 'First summary',
        revisionCount: 1,
      })
      expect(
        data(await plans.getPlan(organizationId, run2, { include_body: true }))
      ).toMatchObject({
        revisionId: two.revisionId,
        bodyMarkdown: 'Revision two',
      })
      data(
        await plans.upsertIssuePlan(organizationId, issueId, {
          bodyMarkdown: 'Revision three',
          status: 'completed',
          expectedRevisionId: two.revisionId ?? '',
        })
      )
      expect(
        data(await plans.getIssuePlan(organizationId, issueId, {})).status
      ).toBe('completed')
      expect(
        data(await plans.getPlan(organizationId, runId, { include_body: true }))
      ).toEqual(historical)
      expect(
        data(await plans.listPlanHistory(organizationId, runId, { limit: 20 }))
      ).toHaveLength(1)
      const compact = data(await getCompactRunContext(organizationId, runId))
      expect(compact.plan).toMatchObject({
        title: 'First',
        summary: 'First summary',
        revisionCount: 1,
      })
      expect(JSON.stringify(compact)).not.toContain('Revision three')
    })

    it('reports the rich format on canonical rich revisions', async () => {
      const richdoc = {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_c1',
            type: 'paragraph',
            data: { content: [{ type: 'text', text: 'Canonical rich' }] },
          },
        ],
      }
      const written = data(
        await plans.upsertPlan(organizationId, runId, {
          title: 'Canonical',
          contentFormat: 'richdoc',
          content: richdoc,
        })
      )
      expect(written.bodyMarkdown).toContain('Canonical rich')
      expect(written.contentFormat).toBe('richdoc')
      expect(written.revisionId).toMatch(/^wrv_/)
      const read = data(
        await plans.getPlan(organizationId, runId, { include_body: true })
      )
      expect(read.contentFormat).toBe('richdoc')
      expect(read.bodyMarkdown).toContain('Canonical rich')
    })

    it('serializes concurrent first-plan writes and rejects cross-issue pins atomically', async () => {
      const input = { bodyMarkdown: 'Same content', sourceRef: 'same-plan' }
      const results = await Promise.all([
        plans.upsertPlan(organizationId, runId, input),
        plans.upsertPlan(organizationId, runId, input),
      ])
      const winners = results.filter((result) => !result.error)
      const losers = results.filter((result) => result.error)
      expect(winners).toHaveLength(1)
      expect(losers).toHaveLength(1)
      expect(losers[0]?.error?.code).toBe('projects/wiki-revision-conflict')
      expect(
        await prisma.wikiPage.count({
          where: { tenantId, implementationPlanStatus: 'active' },
        })
      ).toBe(1)
      expect(await prisma.wikiRevision.count({ where: { tenantId } })).toBe(1)
      const wrongIssue = await prisma.issue.create({
        data: {
          id: generateId('issue'),
          tenantId,
          projectId,
          number: 2,
          identifier: 'FOUND-2',
          title: 'Other',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const bad = await plans.upsertIssuePlan(organizationId, wrongIssue.id, {
        ...input,
        runId,
      })
      expect(bad.error?.code).toBe('projects/invalid-request')
      expect(
        await prisma.wikiPage.count({
          where: { tenantId, issueId: wrongIssue.id },
        })
      ).toBe(0)
      expect(
        (
          await runs.updateRun(organizationId, runId, {
            planPageId: randomUUID(),
            planRevisionId: randomUUID(),
          })
        ).error
      ).not.toBeNull()
    })

    it('retains failed attempt one, completed retry two and a distinct second-run attempt', async () => {
      const task = data(
        await tasks.createRunTask(organizationId, runId, {
          title: 'Retry task',
          status: 'in-progress',
        })
      )
      data(
        await tasks.updateTask(organizationId, task.id, {
          runId,
          status: 'blocked',
          attemptStatus: 'failed',
          blockingReason: 'Compiler failure',
        })
      )
      data(
        await tasks.updateTask(organizationId, task.id, {
          runId,
          status: 'in-progress',
          retry: true,
          attemptSourceRef: 'retry-2',
        })
      )
      data(
        await tasks.updateTask(organizationId, task.id, {
          runId,
          status: 'in-progress',
          retry: true,
          attemptSourceRef: 'retry-2',
        })
      )
      data(
        await tasks.updateTask(organizationId, task.id, {
          runId,
          status: 'completed',
          startedAt: 1700000001,
        })
      )
      const history = data(await tasks.listAttempts(organizationId, task.id))
      expect(history.map((row) => [row.attemptNumber, row.status])).toEqual([
        [1, 'failed'],
        [2, 'completed'],
      ])
      expect(history[0].failureReason).toBe('Compiler failure')
      expect(
        data(await tasks.retrieveTask(organizationId, task.id)).completedAt
      ).not.toBeNull()
      const run2 = data(
        await runs.createRun(organizationId, issueId, { title: 'Retry run' })
      ).run.id
      data(
        await tasks.updateTask(organizationId, task.id, {
          runId: run2,
          status: 'in-progress',
        })
      )
      expect(
        data(await tasks.listAttempts(organizationId, task.id)).map((row) => [
          row.runId,
          row.attemptNumber,
        ])
      ).toEqual([
        [runId, 1],
        [runId, 2],
        [run2, 1],
      ])
    })

    it('reuses a canonical source task while attaching a new run attempt idempotently', async () => {
      const sourceRef = `task:${randomUUID()}`
      const original = data(
        await tasks.createRunTask(organizationId, runId, {
          title: 'Canonical',
          sourceRef,
          status: 'completed',
        })
      )
      const secondRun = data(
        await runs.createRun(organizationId, issueId, { title: 'Next run' })
      ).run.id
      const attached = data(
        await tasks.createRunTask(organizationId, secondRun, {
          title: 'Ignored retry title',
          sourceRef,
        })
      )
      const repeated = data(
        await tasks.createRunTask(organizationId, secondRun, {
          title: 'Ignored retry title',
          sourceRef,
        })
      )
      expect(attached.id).toBe(original.id)
      expect(attached.title).toBe('Canonical')
      expect(attached.status).toBe('completed')
      expect(attached.runAttempt?.status).toBe('pending')
      expect(repeated.runAttempt?.id).toBe(attached.runAttempt?.id)
      expect(
        data(await tasks.listAttempts(organizationId, original.id))
      ).toHaveLength(2)
    })

    it('updates unversioned snapshots idempotently and hashes effective task order', async () => {
      data(
        await updateDevelopmentPolicy(organizationId, projectId, {
          nativeTaskSync: true,
        })
      )
      const session = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'codex-cli',
        })
      ).session
      const source = {
        sessionId: session.id,
        harnessKey: 'codex-cli',
        listId: 'optional-revision',
      }
      const rows = [
        { externalTaskId: 'a', title: 'A', status: 'pending' as const },
        { externalTaskId: 'b', title: 'B', status: 'pending' as const },
      ]
      const first = data(
        await tasks.syncTasks(organizationId, runId, { source, tasks: rows })
      )
      expect(first.revision).toBe(1)
      expect(
        data(
          await tasks.syncTasks(organizationId, runId, { source, tasks: rows })
        ).revision
      ).toBe(1)
      const running = rows.map((row) => ({
        ...row,
        status: 'in-progress' as const,
      }))
      expect(
        data(
          await tasks.syncTasks(organizationId, runId, {
            source,
            tasks: running,
          })
        ).revision
      ).toBe(2)
      const completed = rows.map((row) => ({
        ...row,
        status: 'completed' as const,
      }))
      expect(
        data(
          await tasks.syncTasks(organizationId, runId, {
            source,
            tasks: completed,
          })
        ).revision
      ).toBe(3)
      data(
        await tasks.syncTasks(organizationId, runId, {
          source,
          revision: 4,
          tasks: completed,
        })
      )
      expect(
        (
          await tasks.syncTasks(organizationId, runId, {
            source,
            revision: 4,
            tasks: [...completed].reverse(),
          })
        ).error?.code
      ).toBe('projects/stale-task-revision')
      const secondRun = data(
        await runs.createRun(organizationId, issueId, {
          title: 'Same native source, next run',
        })
      ).run.id
      data(
        await tasks.syncTasks(organizationId, secondRun, {
          source,
          tasks: completed,
        })
      )
      const canonical = data(
        await tasks.listIssueTasks(organizationId, issueId)
      )
      expect(canonical).toHaveLength(2)
      expect(canonical.map((task) => task.position)).toEqual([0, 1])
      const history = data(
        await tasks.listAttempts(organizationId, canonical[0].id)
      )
      expect(
        history.map((attempt) => [
          attempt.runId,
          attempt.attemptNumber,
          attempt.status,
        ])
      ).toEqual([
        [runId, 1, 'completed'],
        [secondRun, 1, 'completed'],
      ])
    })

    it('syncs child-first snapshots, run attempts, retries and concurrent first snapshots', async () => {
      data(
        await updateDevelopmentPolicy(organizationId, projectId, {
          nativeTaskSync: true,
        })
      )
      const session = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'codex',
        })
      ).session
      const input = {
        source: {
          sessionId: session.id,
          harnessKey: 'codex',
          listId: 'native',
        },
        revision: 1,
        tasks: [
          {
            externalTaskId: 'child',
            title: 'Child',
            parentExternalTaskId: 'parent',
            status: 'in-progress' as const,
          },
          { externalTaskId: 'parent', title: 'Parent' },
        ],
      }
      const results = await Promise.all([
        tasks.syncTasks(organizationId, runId, input),
        tasks.syncTasks(organizationId, runId, input),
      ])
      results.forEach(data)
      expect(
        await prisma.implementationTask.count({ where: { tenantId } })
      ).toBe(2)
      const current = data(await tasks.listRunTasks(organizationId, runId))
      expect(current.every((row) => row.runAttempt !== null)).toBe(true)
      expect(current.find((row) => row.title === 'Child')?.parentTaskId).toBe(
        current.find((row) => row.title === 'Parent')?.id
      )
      data(
        await tasks.syncTasks(organizationId, runId, {
          ...input,
          revision: 2,
          tasks: input.tasks.map((row) => ({ ...row, status: 'completed' })),
        })
      )
      data(
        await tasks.syncTasks(organizationId, runId, { ...input, revision: 3 })
      )
      expect(
        await prisma.implementationTaskAttempt.count({
          where: { tenantId, attemptNumber: 2 },
        })
      ).toBe(2)
      const cycle = await tasks.syncTasks(organizationId, runId, {
        ...input,
        revision: 4,
        tasks: [
          { externalTaskId: 'x', title: 'X', parentExternalTaskId: 'y' },
          { externalTaskId: 'y', title: 'Y', parentExternalTaskId: 'x' },
        ],
      })
      expect(cycle.error?.code).toBe('projects/invalid-request')
    })

    it('persists the maximum bounded native snapshot and updates attempts in batches', async () => {
      data(
        await updateDevelopmentPolicy(organizationId, projectId, {
          nativeTaskSync: true,
        })
      )
      const session = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'codex-cli',
        })
      ).session
      const input = {
        source: {
          sessionId: session.id,
          harnessKey: 'codex-cli',
          listId: 'bounded',
        },
        revision: 1,
        tasks: Array.from({ length: 200 }, (_, index) => ({
          externalTaskId: `task-${index}`,
          title: `Task ${index}`,
          status: 'pending' as const,
        })),
      }
      data(await tasks.syncTasks(organizationId, runId, input))
      data(
        await tasks.syncTasks(organizationId, runId, {
          ...input,
          revision: 2,
          tasks: input.tasks.map((row) => ({ ...row, status: 'completed' })),
        })
      )
      expect(
        await prisma.implementationTaskAttempt.count({
          where: { tenantId, runId, status: 'completed' },
        })
      ).toBe(200)
      expect(
        await prisma.implementationTask.count({ where: { tenantId } })
      ).toBe(200)
    })

    it('does not cancel manual or multi-source canonical tasks on authoritative omission', async () => {
      data(
        await updateDevelopmentPolicy(organizationId, projectId, {
          nativeTaskSync: true,
        })
      )
      const session = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'codex',
        })
      ).session
      const input = {
        source: {
          sessionId: session.id,
          harnessKey: 'codex',
          listId: 'native',
        },
        revision: 1,
        tasks: [
          {
            externalTaskId: 'one',
            title: 'Manual promoted',
            status: 'in-progress' as const,
          },
          {
            externalTaskId: 'two',
            title: 'Multi-source',
            status: 'in-progress' as const,
          },
        ],
      }
      data(await tasks.syncTasks(organizationId, runId, input))
      const current = data(await tasks.listRunTasks(organizationId, runId))
      const manual = current.find((row) => row.title === 'Manual promoted')!,
        multi = current.find((row) => row.title === 'Multi-source')!
      await prisma.implementationTask.update({
        where: { id: manual.id },
        data: { origin: 'projects' },
      })
      await prisma.implementationTaskSyncLink.create({
        data: {
          id: randomUUID(),
          tenantId,
          taskId: multi.id,
          harnessSessionId: session.id,
          harnessKey: 'codex',
          externalListId: 'other',
          externalTaskId: 'multi',
          lastSyncedAt: stamp,
        },
      })
      data(
        await tasks.syncTasks(organizationId, runId, {
          ...input,
          revision: 2,
          tasks: [],
          authoritative: true,
        })
      )
      expect(
        data(await tasks.retrieveTask(organizationId, manual.id)).status
      ).toBe('in-progress')
      expect(
        data(await tasks.retrieveTask(organizationId, multi.id)).status
      ).toBe('in-progress')
      expect(
        data(await tasks.listRunTasks(organizationId, runId)).find(
          (row) => row.id === manual.id
        )?.runAttempt?.status
      ).toBe('canceled')
    })

    it('rejects cross-project sessions on execution create/update and accepts neutral sessions', async () => {
      const other = await prisma.project.create({
        data: {
          id: generateId('project'),
          tenantId,
          key: 'OTHER',
          slug: randomUUID(),
          name: 'Other',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const scoped = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId: other.id,
          harnessKey: 'codex',
        })
      ).session
      expect(
        (
          await executions.createExecution(organizationId, runId, {
            role: 'implementer',
            harnessSessionId: scoped.id,
          })
        ).error?.code
      ).toBe('projects/invalid-request')
      const neutral = data(
        await sessions.createOrResumeSession(organizationId, {
          harnessKey: 'codex',
        })
      ).session
      const execution = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          harnessSessionId: neutral.id,
        })
      )
      expect(
        (
          await executions.updateExecution(organizationId, execution.id, {
            harnessSessionId: scoped.id,
          })
        ).error?.code
      ).toBe('projects/invalid-request')
      expect(
        (
          await sessions.createOrResumeSession(organizationId, {
            projectId: 'not-in-tenant',
          })
        ).error?.code
      ).toBe('projects/project-not-found')
      expect(
        (
          await sessions.createOrResumeSession(organizationId, {
            parentSessionId: 'foreign-session',
          })
        ).error?.code
      ).toBe('projects/invalid-request')
      expect(
        (
          await sessions.createOrResumeSession(organizationId, {
            projectId,
            repositoryId: 'foreign-repository',
          })
        ).error
      ).not.toBeNull()
      const unlinkedRepository = await prisma.repository.create({
        data: {
          id: generateId('repository'),
          tenantId,
          name: 'Unlinked',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      expect(
        (
          await sessions.createOrResumeSession(organizationId, {
            projectId,
            repositoryId: unlinkedRepository.id,
          })
        ).error
      ).not.toBeNull()
      const foreignTenant = await prisma.tenant.create({
        data: {
          id: generateId('tenant'),
          organizationId: `foreign-${randomUUID()}`,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      try {
        const foreignParent = await prisma.harnessSession.create({
          data: {
            id: generateId('harnessSession'),
            tenantId: foreignTenant.id,
            startedAt: stamp,
            lastSeenAt: stamp,
            createdAt: stamp,
            updatedAt: stamp,
          },
        })
        expect(
          (
            await sessions.createOrResumeSession(organizationId, {
              parentSessionId: foreignParent.id,
            })
          ).error?.code
        ).toBe('projects/invalid-request')
      } finally {
        await prisma.tenant.delete({ where: { id: foreignTenant.id } })
      }
    })

    it('completes direct execution only after phases/tasks/report/checks are terminal', async () => {
      data(
        await plans.upsertPlan(organizationId, runId, {
          bodyMarkdown: 'Direct plan',
        })
      )
      const phase = data(
        await phases.createStep(organizationId, runId, {
          key: 'build',
          title: 'Build',
          kind: 'phase',
          status: 'running',
        })
      )
      const task = data(
        await tasks.createRunTask(organizationId, runId, {
          title: 'Implement',
          status: 'in-progress',
        })
      )
      const session = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'codex',
        })
      ).session
      const execution = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          harnessSessionId: session.id,
          rawModelIdentifier: 'unknown-observed-model',
        })
      )
      data(
        await executions.updateExecution(organizationId, execution.id, {
          status: 'running',
        })
      )
      data(
        await executions.updateExecution(organizationId, execution.id, {
          status: 'completed',
        })
      )
      data(
        await reports.createExecutionReport(organizationId, execution.id, {
          kind: 'implementation',
          status: 'final',
          outcome: 'completed',
          bodyMarkdown: 'Direct outcome',
          title: 'Done',
        })
      )
      data(
        await executions.createCheck(organizationId, runId, {
          name: 'Direct checks',
          kind: 'integration-test',
          status: 'passed',
        })
      )
      data(await runs.updateRun(organizationId, runId, { status: 'verifying' }))
      const blocked = await runs.completeRun(organizationId, runId)
      expect(blocked.error?.blockers).toEqual(
        expect.arrayContaining([
          { kind: 'steps', ids: [phase.id] },
          { kind: 'tasks', ids: [task.runAttempt!.id] },
        ])
      )
      data(
        await phases.updateStep(organizationId, phase.id, {
          status: 'completed',
        })
      )
      data(
        await tasks.updateTask(organizationId, task.id, {
          runId,
          status: 'completed',
        })
      )
      expect(data(await runs.completeRun(organizationId, runId)).status).toBe(
        'completed'
      )
      expect(
        (
          await tasks.updateTask(organizationId, task.id, {
            runId,
            status: 'in-progress',
          })
        ).error?.code
      ).toBe('projects/run-immutable')
      const response = await request(createApp())
        .get(`/v1/organizations/${organizationId}/delivery/runs/${runId}`)
        .set('X-876-Service-Token', 'scoped-test-token')
      expect(response.status).toBe(200)
    })
    it('preserves delegated brief, child task, final reports and parent acceptance', async () => {
      data(
        await runs.updateRun(organizationId, runId, { strategy: 'delegated' })
      )
      const parent = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
        })
      )
      const brief = data(
        await phases.createBrief(organizationId, runId, {
          key: 'child',
          title: 'Child task',
          bodyMarkdown: 'Implement the scoped child task',
        })
      )
      const session = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'codex-cli',
        })
      ).session
      const child = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
          briefId: brief.id,
          harnessSessionId: session.id,
        })
      )
      const task = data(
        await tasks.createRunTask(organizationId, runId, {
          title: 'Child work',
          status: 'in-progress',
          assignedExecutionId: child.id,
        })
      )
      data(
        await tasks.updateTask(organizationId, task.id, {
          runId,
          status: 'completed',
        })
      )
      for (const execution of [child, parent]) {
        data(
          await executions.updateExecution(organizationId, execution.id, {
            status: 'running',
          })
        )
        data(
          await executions.updateExecution(organizationId, execution.id, {
            status: 'completed',
          })
        )
        data(
          await reports.createExecutionReport(organizationId, execution.id, {
            kind:
              execution.id === parent.id ? 'orchestration' : 'implementation',
            status: 'final',
            outcome: 'completed',
            bodyMarkdown: 'Scoped outcome',
          })
        )
      }
      data(
        await executions.acceptExecution(organizationId, child.id, {
          acceptedByExecutionId: parent.id,
        })
      )
      data(
        await executions.createCheck(organizationId, runId, {
          name: 'Delegated verification',
          kind: 'integration-test',
          status: 'passed',
        })
      )
      data(await runs.updateRun(organizationId, runId, { status: 'verifying' }))
      expect(data(await runs.completeRun(organizationId, runId)).status).toBe(
        'completed'
      )
      expect(
        data(await phases.retrieveBrief(organizationId, brief.id)).status
      ).toBe('completed')
    })

    it('retains model and session history across quota exhaustion and continuation', async () => {
      const first = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'opencode',
        })
      ).session
      const second = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'codex-cli',
        })
      ).session
      const a = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          harnessSessionId: first.id,
          rawModelIdentifier: 'muse-spark-1.3-contributor',
        })
      )
      data(
        await executions.updateExecution(organizationId, a.id, {
          status: 'running',
        })
      )
      data(
        await executions.updateExecution(organizationId, a.id, {
          status: 'quota-exhausted',
        })
      )
      const b = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          harnessSessionId: second.id,
          rawModelIdentifier: 'gpt-6',
        })
      )
      expect(
        await prisma.agentExecution.findMany({ where: { tenantId, runId } })
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: a.id,
            harnessSessionId: first.id,
            status: 'quota-exhausted',
          }),
          expect.objectContaining({
            id: b.id,
            harnessSessionId: second.id,
            status: 'queued',
          }),
        ])
      )
    })

    it('serializes phase creation against completion without terminal-run active phases', async () => {
      data(await runs.updateRun(organizationId, runId, { status: 'verifying' }))
      const [completion, phase] = await Promise.all([
        runs.completeRun(organizationId, runId),
        phases.createStep(organizationId, runId, {
          key: 'concurrent',
          title: 'Concurrent phase',
          kind: 'phase',
          status: 'running',
        }),
      ])
      expect((completion.data !== null) !== (phase.data !== null)).toBe(true)
      if (completion.data)
        expect(phase.error?.code).toBe('projects/run-immutable')
      else
        expect(completion.error?.blockers).toEqual([
          { kind: 'steps', ids: [phase.data?.id] },
        ])
    })
  }
)

describe('task lifecycle timestamps', () => {
  it('derives terminal timestamp independently of explicit startedAt and clears it on reopen', () => {
    const empty = { startedAt: null, completedAt: null, canceledAt: null }
    const completed = taskLifecycleTimestamps('completed', empty, 20n, {
      startedAt: 10n,
    })
    expect(completed).toEqual({
      startedAt: 10n,
      completedAt: 20n,
      canceledAt: null,
    })
    expect(taskLifecycleTimestamps('in-progress', completed, 30n)).toEqual({
      startedAt: 10n,
      completedAt: null,
      canceledAt: null,
    })
    expect(taskLifecycleTimestamps('canceled', completed, 30n)).toEqual({
      startedAt: 10n,
      completedAt: null,
      canceledAt: 30n,
    })
    expect(taskLifecycleTimestamps('completed', completed, 40n)).toEqual(
      completed
    )
  })
})
