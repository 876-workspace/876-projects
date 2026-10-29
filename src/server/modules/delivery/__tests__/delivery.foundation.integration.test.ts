import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import request from 'supertest'
import {
  runContextSchema,
  compactRunContextSchema,
} from '@876/projects/contracts'
import { createApp } from '../../../application.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as plans from '../delivery.plan-doc-service.js'
import * as runs from '../delivery.service.js'
import {
  updateDevelopmentPolicy,
  adoptTrackingPolicyVersion,
} from '../delivery.policy-service.js'
import * as executions from '../delivery.execution-service.js'
import { hashDelegationToken } from '../delivery.delegation-service.js'
import { authorizeWorkerRequest } from '../delivery.worker-authorization.js'
import { prepareDelegation } from '../delivery.prepare-service.js'
import * as dispatch from '../delivery.dispatch-repository.js'
import {
  readRouting,
  updateRouting,
} from '../../agent-configuration/agent-routing.service.js'
import {
  createDelegationClaim,
  consumeDelegationClaim,
  bindExecutionRuntime,
  updateExternalRuntime,
  createAccessRequest,
  decideAccessRequest,
  refreshDelegationToken,
  replaceDelegationClaim,
  exchangeDelegationClaim,
  createExecution as createExecutionRow,
} from '../delivery.repository.js'
import * as reports from '../delivery.report-service.js'
import * as goals from '../delivery.plan-service.js'
import * as tasks from '../../run-tasks/index.js'
import * as sessions from '../../harness-sessions/index.js'
import {
  getCompactRunContext,
  getRunContext,
} from '../delivery.context-service.js'
import { reconcile } from '../../software/software.reconcile.js'
import { publishDraft } from '../../docs/docs.revisions.js'
import { taskLifecycleTimestamps } from '../../run-tasks/run-task.lifecycle.js'
import { canMerge } from '@876/projects/contracts'

// Prisma's pg adapter needs the schema explicitly for isolated-schema runs.
vi.mock('../../../db/index.js', async (importOriginal) => {
  const url = process.env.PROJECTS_DATABASE_URL
  const schema = url && new URL(url).searchParams.get('schema')
  if (!url || !schema) return importOriginal()
  const [{ PrismaPg }, { Pool }, { PrismaClient }] = await Promise.all([
    import('@prisma/adapter-pg'),
    import('pg'),
    import('../../../db/generated/prisma/client.js'),
  ])
  const pool = new Pool({
    connectionString: url,
    options: `-c search_path=${schema}`,
  })
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool, { schema }) })
  return {
    prisma,
    disconnectDb: async () => {
      await prisma.$disconnect()
      await pool.end()
    },
  }
})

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

    /**
     * Establish 0B v1-lease admission for a test-owned execution: mark it
     * running and claim a covering presence lease on its session. Service
     * claims (completion, reports, attributed checks) then evaluate as
     * admitted at L1 without live observer rows.
     */
    async function admitExecution(
      sessionId: string | null,
      executionId: string
    ): Promise<void> {
      const now = Math.floor(Date.now() / 1000)
      await prisma.execution.update({
        where: { id: executionId },
        data: { status: 'running', startedAt: BigInt(now) },
      })
    }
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
      await createIssueFixture({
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
      for (const status of ['planning', 'ready'] as const)
        data(await runs.updateRun(organizationId, runId, { status }))
      // Domain fixtures below establish their own runtime/admission identities.
      await prisma.run.update({
        where: { id: runId },
        data: { status: 'implementing' },
      })
    })
    afterEach(async () => {
      await prisma.workAuthorizationEvent.deleteMany({ where: { tenantId } })
      await prisma.harnessSession.deleteMany({ where: { tenantId } })
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)

    it('stores launch provenance in the execution creation transaction', async () => {
      const id = generateId('execution')
      const launchProvenance = {
        launchSource: 'external',
        requestedHarness: 'requested',
        resolvedHarness: 'resolved',
        requestedModel: 'model',
        resolvedModel: 'model',
        requestedEffort: null,
        resolvedEffort: null,
        requestedAccess: null,
        resolvedAccess: null,
      }
      const execution = await createExecutionRow({
        id,
        tenantId,
        runId,
        stepId: null,
        briefId: null,
        parentExecutionId: null,
        delegationDepth: 0,
        sourceRef: null,
        harnessSessionId: null,
        role: 'worker',
        harnessKey: null,
        harnessVersion: null,
        routeKey: null,
        rawProfile: null,
        modelKey: null,
        rawModelIdentifier: null,
        reasoningEffort: null,
        rawReasoningEffort: null,
        status: 'queued',
        startedAt: null,
        createdAt: stamp,
        updatedAt: stamp,
        launchProvenance,
      })
      expect(execution?.id).toBe(id)
      expect(
        await prisma.executionLaunchProvenance.findUnique({
          where: { executionId: id },
        })
      ).toEqual({
        executionId: id,
        ...launchProvenance,
        taskId: null,
        briefId: null,
      })
    })

    it('binds a child once under its parent and rejects conflicting retries', async () => {
      const parent = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
        })
      )
      const child = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
        })
      )
      await prisma.executionLaunchProvenance.create({
        data: {
          executionId: child.id,
          launchSource: 'test',
          requestedHarness: 'requested',
        },
      })
      const binding = {
        provider: 'provider',
        authority: 'external' as const,
        taskRef: 'task',
        threadRef: null,
        runRef: null,
        nodeRef: null,
        harness: 'codex',
        model: 'resolved-model',
        reasoningEffort: 'high',
        accessMode: 'standard',
        metadata: null,
      }
      const input = {
        tenantId,
        runId,
        executionId: child.id,
        parentExecutionId: parent.id,
        binding,
      }
      expect(
        await bindExecutionRuntime({ ...input, parentExecutionId: 'other' })
      ).toBe('not-found')
      expect(await bindExecutionRuntime({ ...input, runId: 'other' })).toBe(
        'not-found'
      )
      expect(
        await Promise.all([
          bindExecutionRuntime(input),
          bindExecutionRuntime(input),
        ])
      ).toEqual(['bound', 'bound'])
      expect(
        await prisma.executionLaunchProvenance.findUniqueOrThrow({
          where: { executionId: child.id },
        })
      ).toMatchObject({
        requestedHarness: 'requested',
        resolvedHarness: 'codex',
        resolvedModel: 'resolved-model',
        resolvedEffort: 'high',
        resolvedAccess: 'standard',
      })
      expect(
        await bindExecutionRuntime({
          ...input,
          binding: { ...binding, authority: 'projects' },
        })
      ).toBe('conflict')
      expect(
        (
          await prisma.executionRuntimeBinding.findUniqueOrThrow({
            where: { executionId: child.id },
          })
        ).authority
      ).toBe('external')
      const runtime = {
        tenantId,
        runId,
        executionId: child.id,
        parentExecutionId: parent.id,
        status: 'running' as const,
        exitCode: null,
        terminationReason: null,
        updatedAt: stamp,
      }
      expect(await updateExternalRuntime(runtime)).toBe('updated')
      expect(
        await updateExternalRuntime({
          ...runtime,
          status: 'completed',
          exitCode: 0,
        })
      ).toBe('updated')
      expect(
        await updateExternalRuntime({
          ...runtime,
          status: 'failed',
          exitCode: 1,
        })
      ).toBe('ignored')
      expect(await bindExecutionRuntime(input)).toBe('bound')
      expect(
        await prisma.executionRuntimeBinding.findUniqueOrThrow({
          where: { executionId: child.id },
        })
      ).toMatchObject({ runtimeStatus: 'completed', exitCode: 0 })
      const second = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
        })
      )
      expect(
        await bindExecutionRuntime({ ...input, executionId: second.id })
      ).toBe('bound')
      await prisma.executionReport.create({
        data: {
          id: `report-${second.id}`,
          tenantId,
          executionId: second.id,
          sequence: 1,
          kind: 'implementation',
          status: 'final',
          result: 'completed',
          title: 'Done',
          bodyMarkdown: 'Done',
          submittedAt: stamp,
          finalizedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      expect(
        await updateExternalRuntime({
          ...runtime,
          executionId: second.id,
          status: 'failed',
          exitCode: 1,
        })
      ).toBe('ignored')
    })

    it('grants exactly one issue operation to the existing credential atomically', async () => {
      const parent = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
        })
      )
      const child = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
        })
      )
      const now = BigInt(Math.floor(Date.now() / 1000))
      const tokenId = `access-token-${child.id}`
      const rawToken = `pjdt_test_${child.id}`
      await prisma.delegationToken.create({
        data: {
          id: tokenId,
          tenantId,
          executionId: child.id,
          runId,
          projectId,
          issueIds: [],
          capabilities: ['issue.read', 'issue.comment.write'],
          tokenHash: hashDelegationToken(rawToken),
          createdByExecutionId: parent.id,
          expiresAt: now + 3600n,
          createdAt: now,
          scopeVersion: 2,
        },
      })
      const operation = {
        organizationId,
        token: rawToken,
        method: 'POST',
        route: '/issues/:issueRef/comments',
        params: { issueRef: issueId },
        body: {},
      }
      expect(await authorizeWorkerRequest(operation)).toBe(false)
      const request = await createAccessRequest({
        id: `access-${child.id}`,
        tenantId,
        executionId: child.id,
        parentExecutionId: parent.id,
        tokenId,
        issueId,
        capability: 'issue.comment.write',
        access: 'write',
        reason: 'Need to report',
        createdAt: now,
      })
      const decision = {
        tenantId,
        runId,
        requestId: request.id,
        parentExecutionId: parent.id,
        approve: true,
        reason: null,
        timestamp: now,
      }
      expect(
        (
          await Promise.all([
            decideAccessRequest(decision),
            decideAccessRequest(decision),
          ])
        ).sort()
      ).toEqual(['approved', 'conflict'])
      const token = await prisma.delegationToken.findUniqueOrThrow({
        where: { id: tokenId },
      })
      expect(token.issueIds).toEqual([])
      expect(token.readIssueIds).toEqual([issueId])
      expect(token.extraIssueGrants).toEqual([
        { issueId, capability: 'issue.comment.write' },
      ])
      expect(await authorizeWorkerRequest(operation)).toBe(true)
      const runRead = {
        organizationId,
        token: rawToken,
        method: 'GET',
        route: '/delivery/runs/:runId',
        params: { runId },
        body: {},
      }
      expect(await authorizeWorkerRequest(runRead)).toBe(false)
      const capabilityRequest = await createAccessRequest({
        id: `capability-${child.id}`,
        tenantId,
        executionId: child.id,
        parentExecutionId: parent.id,
        tokenId,
        issueId,
        capability: 'run.read',
        access: 'capability',
        reason: 'Need Run context',
        createdAt: now,
      })
      expect(
        await decideAccessRequest({
          ...decision,
          requestId: capabilityRequest.id,
        })
      ).toBe('approved')
      expect(await authorizeWorkerRequest(runRead)).toBe(true)
      expect(
        await authorizeWorkerRequest({
          ...runRead,
          params: { runId: 'another-run' },
        })
      ).toBe(false)
      const transition = {
        organizationId,
        token: rawToken,
        method: 'PATCH',
        route: '/issues/:issueRef',
        params: { issueRef: issueId },
        body: { status: 'done' },
      }
      expect(await authorizeWorkerRequest(transition)).toBe(false)
      const transitionRequest = await createAccessRequest({
        id: `transition-${child.id}`,
        tenantId,
        executionId: child.id,
        parentExecutionId: parent.id,
        tokenId,
        issueId,
        capability: 'issue.transition',
        access: 'write',
        reason: 'Complete the issue',
        createdAt: now,
      })
      expect(
        await decideAccessRequest({
          ...decision,
          requestId: transitionRequest.id,
        })
      ).toBe('approved')
      expect(await authorizeWorkerRequest(transition)).toBe(true)
      expect(
        (
          await refreshDelegationToken(
            tenantId,
            tokenId,
            parent.id,
            now,
            now + 7200n
          )
        )?.expiresAt
      ).toBe(now + 7200n)
      expect(
        await refreshDelegationToken(
          tenantId,
          tokenId,
          'unrelated',
          now,
          now + 7200n
        )
      ).toBeNull()
    })

    it('resolves organization routing through active harness-model catalog bindings', async () => {
      const suffix = randomUUID()
      const now = BigInt(Math.floor(Date.now() / 1000))
      const providerKey = `routing-provider-${suffix}`
      const modelKey = `routing-model-${suffix}`
      const bindingId = `routing-binding-${suffix}`
      const existing = await prisma.aiHarness.findUnique({
        where: { key: 'codex-cli' },
      })
      await prisma.aiProvider.create({
        data: {
          id: `provider-${suffix}`,
          key: providerKey,
          name: 'Routing test',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.aiModel.create({
        data: {
          id: `model-${suffix}`,
          key: modelKey,
          name: 'Routing test',
          providerKey,
          aliases: [],
          lifecycle: 'active',
          createdAt: now,
          updatedAt: now,
        },
      })
      if (!existing)
        await prisma.aiHarness.create({
          data: {
            id: `harness-${suffix}`,
            key: 'codex-cli',
            name: 'Codex',
            capabilities: [],
            status: 'active',
            createdAt: now,
            updatedAt: now,
          },
        })
      try {
        await prisma.aiHarnessModel.create({
          data: {
            id: bindingId,
            harnessKey: 'codex-cli',
            modelKey,
            rawModelIdentifier: `native-${suffix}`,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          },
        })
        expect(
          (
            await updateRouting(organizationId, {
              harnessOrder: ['codex'],
              modelsByHarness: { codex: modelKey },
            })
          ).error
        ).toBeNull()
        expect(
          (await readRouting(organizationId)).data?.resolvedModels
        ).toEqual({ codex: `native-${suffix}` })
        await prisma.aiModel.update({
          where: { key: modelKey },
          data: { lifecycle: 'restricted' },
        })
        expect(
          (await readRouting(organizationId)).data?.resolvedModels
        ).toEqual({})
        await prisma.aiModel.update({
          where: { key: modelKey },
          data: { lifecycle: 'active' },
        })
        await prisma.aiHarnessModel.update({
          where: { id: bindingId },
          data: { status: 'retired' },
        })
        expect(
          (await readRouting(organizationId)).data?.resolvedModels
        ).toEqual({})
      } finally {
        await prisma.aiHarnessModel.deleteMany({ where: { id: bindingId } })
        await prisma.aiModel.deleteMany({ where: { key: modelKey } })
        await prisma.aiProvider.deleteMany({ where: { key: providerKey } })
        if (!existing)
          await prisma.aiHarness.deleteMany({ where: { key: 'codex-cli' } })
      }
    })

    it('leases Run work by priority and dependency and requires a final report for completion', async () => {
      const parent = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
        })
      )
      const first = data(
        await tasks.createRunTask(organizationId, runId, {
          title: 'First queued task',
          status: 'in-progress',
          assignedExecutionId: parent.id,
        })
      )
      const second = data(
        await tasks.createRunTask(organizationId, runId, {
          title: 'Second queued task',
          status: 'in-progress',
          assignedExecutionId: parent.id,
        })
      )
      const brief = data(
        await goals.createBrief(organizationId, runId, {
          key: `queue-${parent.id}`.replaceAll('_', '-'),
          title: 'Queue work',
          bodyMarkdown: 'Do the work.',
        })
      )
      const now = BigInt(Math.floor(Date.now() / 1000))
      const base = {
        parentExecutionId: parent.id,
        issueId,
        briefId: brief.id,
        spec: {
          harness: 'codex',
          role: 'implementer' as const,
          access: 'standard' as const,
          worktree: '/tmp/queue-test',
        },
        policy: [{ effort: 'medium' }, { effort: 'high' }],
      }
      const a = await dispatch.enqueue(
        tenantId,
        runId,
        `queue-a-${parent.id}`,
        { ...base, taskId: first.id, priority: 10, dependsOn: [] },
        now
      )
      const b = await dispatch.enqueue(
        tenantId,
        runId,
        `queue-b-${parent.id}`,
        { ...base, taskId: second.id, priority: 20, dependsOn: [a!.id] },
        now
      )
      expect(a && b).toBeTruthy()
      await dispatch.configure(tenantId, runId, { concurrency: 1 })
      const supervisor = await dispatch.supervisorLease(
        tenantId,
        runId,
        { parentExecutionId: parent.id, leaseSeconds: 120, release: false },
        now
      )
      if (!supervisor) throw new Error('Supervisor lease was not acquired')
      const nested = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
          parentExecutionId: parent.id,
        })
      )
      const nestedSupervisor = await dispatch.supervisorLease(
        tenantId,
        runId,
        { parentExecutionId: nested.id, leaseSeconds: 120, release: false },
        now
      )
      expect(nestedSupervisor?.leaseId).toBeTruthy()
      expect(
        await dispatch.supervisorLease(
          tenantId,
          runId,
          { parentExecutionId: parent.id, leaseSeconds: 120, release: false },
          now
        )
      ).toBeNull()
      const request = {
        parentExecutionId: parent.id,
        supervisorLeaseId: supervisor.leaseId,
        leaseSeconds: 120,
      }
      const claims = await Promise.all([
        dispatch.claim(tenantId, runId, request, now),
        dispatch.claim(tenantId, runId, request, now),
      ])
      expect(claims.filter(Boolean)).toHaveLength(1)
      const firstClaim = claims.find(Boolean)!
      expect(firstClaim.item.id).toBe(a!.id)
      const child = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
          taskId: first.id,
          briefId: brief.id,
          issueId,
        })
      )
      expect(
        await dispatch.heartbeat(
          tenantId,
          runId,
          a!.id,
          {
            parentExecutionId: parent.id,
            leaseId: firstClaim.attempt.leaseId,
            leaseSeconds: 120,
            executionId: child.id,
            baseRevision: 'a'.repeat(40),
          },
          now
        )
      ).toBe(true)
      await prisma.execution.update({
        where: { id: child.id },
        data: { status: 'completed', finishedAt: now },
      })
      await prisma.verification.create({
        data: {
          id: `queue-check-${child.id}`,
          tenantId,
          runId,
          executionId: child.id,
          name: 'Tests',
          kind: 'test',
          status: 'passed',
          createdAt: now,
          updatedAt: now,
        },
      })
      const missing = await dispatch.finish(
        tenantId,
        runId,
        a!.id,
        {
          parentExecutionId: parent.id,
          leaseId: firstClaim.attempt.leaseId,
          processResult: 'exited',
          resultRevision: 'b'.repeat(40),
        },
        now
      )
      expect(missing).toMatchObject({ state: 'queued', status: 'failed' })
      expect(
        await prisma.runDispatchAttempt.findUniqueOrThrow({
          where: { id: firstClaim.attempt.id },
        })
      ).toMatchObject({
        baseRevision: 'a'.repeat(40),
        resultRevision: 'b'.repeat(40),
        verificationCount: 1,
      })
      const retry = await dispatch.claim(tenantId, runId, request, now)
      expect(retry?.item.id).toBe(a!.id)
      const retryChild = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
          taskId: first.id,
          briefId: brief.id,
          issueId,
        })
      )
      await dispatch.heartbeat(
        tenantId,
        runId,
        a!.id,
        {
          parentExecutionId: parent.id,
          leaseId: retry!.attempt.leaseId,
          leaseSeconds: 120,
          executionId: retryChild.id,
        },
        now
      )
      await prisma.execution.update({
        where: { id: retryChild.id },
        data: { status: 'completed', finishedAt: now },
      })
      await prisma.executionReport.create({
        data: {
          id: `queue-report-${retryChild.id}`,
          tenantId,
          executionId: retryChild.id,
          sequence: 1,
          kind: 'implementation',
          status: 'final',
          result: 'completed',
          title: 'Done',
          bodyMarkdown: 'Done',
          submittedAt: now,
          finalizedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      })
      expect(
        await dispatch.finish(
          tenantId,
          runId,
          a!.id,
          {
            parentExecutionId: parent.id,
            leaseId: retry!.attempt.leaseId,
            processResult: 'exited',
          },
          now
        )
      ).toMatchObject({ state: 'completed', status: 'completed' })
      expect(
        (await dispatch.claim(tenantId, runId, request, now))?.item.id
      ).toBe(b!.id)
    })

    it('classifies a blocked early attempt with explicit no-work evidence as failed', async () => {
      const parent = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
        })
      )
      const task = data(
        await tasks.createRunTask(organizationId, runId, {
          title: 'Blocked worker',
          status: 'in-progress',
          assignedExecutionId: parent.id,
        })
      )
      const brief = data(
        await goals.createBrief(organizationId, runId, {
          key: `blocked-${parent.id}`.replaceAll('_', '-'),
          title: 'Blocked worker',
          bodyMarkdown: 'Do the work.',
        })
      )
      const now = BigInt(Math.floor(Date.now() / 1000))
      const item = await dispatch.enqueue(
        tenantId,
        runId,
        `blocked-${parent.id}`,
        {
          parentExecutionId: parent.id,
          issueId,
          taskId: task.id,
          briefId: brief.id,
          priority: 0,
          dependsOn: [],
          spec: {
            harness: 'codex',
            role: 'implementer',
            access: 'standard',
            worktree: '/tmp/blocked',
          },
          policy: [{ effort: 'medium' }],
        },
        now
      )
      const supervisor = await dispatch.supervisorLease(
        tenantId,
        runId,
        { parentExecutionId: parent.id, leaseSeconds: 120, release: false },
        now
      )
      const claimed = await dispatch.claim(
        tenantId,
        runId,
        {
          parentExecutionId: parent.id,
          supervisorLeaseId: supervisor!.leaseId,
          leaseSeconds: 120,
        },
        now
      )
      const child = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
          taskId: task.id,
          briefId: brief.id,
          issueId,
        })
      )
      await dispatch.heartbeat(
        tenantId,
        runId,
        item!.id,
        {
          parentExecutionId: parent.id,
          leaseId: claimed!.attempt.leaseId,
          leaseSeconds: 120,
          executionId: child.id,
          baseRevision: 'a'.repeat(40),
        },
        now
      )
      await prisma.execution.update({
        where: { id: child.id },
        data: {
          status: 'completed',
          sessionStage: 'blocked',
          sessionOutcome: 'handed_off',
          runtimeConfiguration: { changedPaths: [] },
          finishedAt: now + 10n,
        },
      })
      await prisma.executionReport.create({
        data: {
          id: `blocked-report-${child.id}`,
          tenantId,
          executionId: child.id,
          sequence: 1,
          kind: 'implementation',
          status: 'final',
          result: 'partial',
          title: 'Blocked',
          summary: 'Credential denied',
          bodyMarkdown: 'No work performed.',
          submittedAt: now,
          finalizedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      })
      expect(
        await dispatch.finish(
          tenantId,
          runId,
          item!.id,
          {
            parentExecutionId: parent.id,
            leaseId: claimed!.attempt.leaseId,
            processResult: 'exited',
            resultRevision: 'a'.repeat(40),
          },
          now + 10n
        )
      ).toMatchObject({
        state: 'blocked',
        status: 'failed',
        summary: 'Credential denied',
      })
      expect(
        await prisma.execution.findUniqueOrThrow({ where: { id: child.id } })
      ).toMatchObject({ sessionOutcome: 'handed_off' })
    })

    it('does not replace or free the slot of a silent execution until it ends', async () => {
      const parent = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
        })
      )
      const task = data(
        await tasks.createRunTask(organizationId, runId, {
          title: 'Silent worker',
          status: 'in-progress',
          assignedExecutionId: parent.id,
        })
      )
      const brief = data(
        await goals.createBrief(organizationId, runId, {
          key: `silent-${parent.id}`.replaceAll('_', '-'),
          title: 'Silent worker',
          bodyMarkdown: 'Do the work.',
        })
      )
      const now = BigInt(Math.floor(Date.now() / 1000))
      const item = await dispatch.enqueue(
        tenantId,
        runId,
        `silent-${parent.id}`,
        {
          parentExecutionId: parent.id,
          issueId,
          taskId: task.id,
          briefId: brief.id,
          priority: 0,
          dependsOn: [],
          spec: {
            harness: 'codex',
            role: 'implementer',
            access: 'standard',
            worktree: '/tmp/silent',
          },
          policy: [{ effort: 'medium' }, { effort: 'high' }],
        },
        now
      )
      const supervisor = await dispatch.supervisorLease(
        tenantId,
        runId,
        { parentExecutionId: parent.id, leaseSeconds: 300, release: false },
        now
      )
      const claim = {
        parentExecutionId: parent.id,
        supervisorLeaseId: supervisor!.leaseId,
        leaseSeconds: 30,
      }
      const first = await dispatch.claim(tenantId, runId, claim, now)
      const child = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
          taskId: task.id,
          briefId: brief.id,
          issueId,
        })
      )
      expect(
        await dispatch.heartbeat(
          tenantId,
          runId,
          item!.id,
          {
            parentExecutionId: parent.id,
            leaseId: first!.attempt.leaseId,
            leaseSeconds: 30,
            executionId: child.id,
          },
          now
        )
      ).toBe(true)
      expect(await dispatch.claim(tenantId, runId, claim, now + 31n)).toBeNull()
      expect(
        (
          await prisma.runDispatchItem.findUniqueOrThrow({
            where: { id: item!.id },
          })
        ).state
      ).toBe('running')
      await prisma.execution.update({
        where: { id: child.id },
        data: { status: 'failed', finishedAt: now + 32n },
      })
      const retry = await dispatch.claim(tenantId, runId, claim, now + 32n)
      expect(retry?.item.id).toBe(item!.id)
      expect(
        await dispatch.finish(
          tenantId,
          runId,
          item!.id,
          {
            parentExecutionId: parent.id,
            leaseId: retry!.attempt.leaseId,
            processResult: 'failed',
          },
          now + 32n
        )
      ).toMatchObject({ state: 'blocked' })
      expect(
        await dispatch.retry(
          tenantId,
          runId,
          item!.id,
          'other-parent',
          [{ effort: 'high' }],
          now + 33n
        )
      ).toBeNull()
      expect(
        await dispatch.retry(
          tenantId,
          runId,
          item!.id,
          parent.id,
          [],
          now + 33n
        )
      ).toBeNull()
      expect(
        await dispatch.retry(
          tenantId,
          runId,
          item!.id,
          parent.id,
          [{ effort: 'high' }],
          now + 33n
        )
      ).toMatchObject({ state: 'queued', attemptCount: 2 })
      expect(
        (await dispatch.claim(tenantId, runId, claim, now + 33n))?.attempt
          .attemptNumber
      ).toBe(3)
    })

    it('closes a worker plan when launcher reconciliation ends the execution', async () => {
      const parent = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
        })
      )
      const child = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
        })
      )
      const task = data(
        await tasks.createRunTask(organizationId, runId, {
          title: 'Unfinished worker plan',
          status: 'in-progress',
          assignedExecutionId: child.id,
        })
      )
      data(
        await executions.updateExecution(organizationId, child.id, {
          status: 'running',
        })
      )
      data(
        await executions.updateExecution(organizationId, child.id, {
          status: 'failed',
          terminationReason: 'No final report',
        })
      )
      expect(
        await prisma.runTask.findUniqueOrThrow({ where: { id: task.id } })
      ).toMatchObject({ status: 'skipped' })
    })

    it('admits only one concurrent delegation for a task', async () => {
      const parent = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
        })
      )
      const task = data(
        await tasks.createRunTask(organizationId, runId, {
          title: 'Concurrent task',
          status: 'in-progress',
          assignedExecutionId: parent.id,
        })
      )
      const brief = data(
        await goals.createBrief(organizationId, runId, {
          key: `brief-${parent.id}`,
          title: 'Concurrent task',
          bodyMarkdown: 'Implement the work.',
        })
      )
      const input = {
        parentExecutionId: parent.id,
        taskId: task.id,
        briefId: brief.id,
        issueId,
        role: 'implementer' as const,
        harness: 'codex',
        access: 'standard' as const,
        hostSupportsMcp: true,
      }
      const outcomes = await Promise.all([
        prepareDelegation(
          organizationId,
          runId,
          { ...input, sourceRef: `prepare-a-${parent.id}` },
          null
        ),
        prepareDelegation(
          organizationId,
          runId,
          { ...input, sourceRef: `prepare-b-${parent.id}` },
          null
        ),
      ])
      expect(outcomes.filter((item) => item.data !== null)).toHaveLength(1)
      expect(outcomes.find((item) => item.error)?.error?.code).toBe(
        'projects/task-already-delegated'
      )
    })

    it('exchanges a bounded claim once and rejects a revoked parent credential', async () => {
      const parent = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
        })
      )
      const child = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
        })
      )
      const now = BigInt(Math.floor(Date.now() / 1000))
      const parentToken = `parent-${child.id}`
      await prisma.delegationToken.create({
        data: {
          id: parentToken,
          tenantId,
          executionId: parent.id,
          runId,
          projectId,
          issueIds: [issueId],
          capabilities: ['issue.read'],
          scopeVersion: 2,
          scopeRole: 'orchestrator',
          tokenHash: `parent-hash-${child.id}`,
          expiresAt: now + 3600n,
          createdAt: now,
        },
      })
      const claim = {
        tokenHash: `claim-${child.id}`,
        tenantId,
        runId,
        executionId: child.id,
        createdByExecutionId: parent.id,
        creatorTokenId: parentToken,
        capabilities: ['issue.read'],
        expiresAt: now + 300n,
      }
      expect(await replaceDelegationClaim(claim)).toBe(true)
      const exchange = {
        tenantId,
        claimHash: claim.tokenHash,
        tokenId: `child-token-${child.id}`,
        tokenHash: `child-hash-${child.id}`,
        eventId: `claim-event-${child.id}`,
        now,
        expiresAt: now + 7200n,
      }
      const results = await Promise.all([
        exchangeDelegationClaim(exchange),
        exchangeDelegationClaim(exchange),
      ])
      expect(results.filter(Boolean)).toHaveLength(1)
      expect(results.find(Boolean)).toMatchObject({
        executionId: child.id,
        capabilities: ['issue.read'],
        issueIds: [issueId],
      })
      const second = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
          parentExecutionId: parent.id,
        })
      )
      const nextClaim = {
        ...claim,
        tokenHash: `claim-${second.id}`,
        executionId: second.id,
      }
      expect(await replaceDelegationClaim(nextClaim)).toBe(true)
      await prisma.delegationToken.update({
        where: { id: parentToken },
        data: { revokedAt: now },
      })
      expect(
        await exchangeDelegationClaim({
          ...exchange,
          claimHash: nextClaim.tokenHash,
          tokenId: `child-token-${second.id}`,
          tokenHash: `child-hash-${second.id}`,
        })
      ).toBeNull()
    })

    it('consumes an unexpired execution claim at most once across concurrent requests', async () => {
      const execution = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
        })
      )
      await createDelegationClaim({
        tokenHash: 'claim-hash',
        tenantId,
        executionId: execution.id,
        createdByExecutionId: 'parent',
        expiresAt: stamp + 60n,
      })
      expect(
        await consumeDelegationClaim('other-tenant', 'claim-hash', stamp)
      ).toBeNull()
      const results = await Promise.all([
        consumeDelegationClaim(tenantId, 'claim-hash', stamp),
        consumeDelegationClaim(tenantId, 'claim-hash', stamp),
      ])
      expect(results.filter(Boolean)).toHaveLength(1)
      expect(
        await consumeDelegationClaim(tenantId, 'claim-hash', stamp)
      ).toBeNull()
    })

    it('rejects expired claims and claims for terminal executions', async () => {
      const execution = data(
        await executions.createExecution(organizationId, runId, {
          role: 'implementer',
        })
      )
      for (const tokenHash of ['expired-hash', 'terminal-hash'])
        await createDelegationClaim({
          tokenHash,
          tenantId,
          executionId: execution.id,
          createdByExecutionId: 'parent',
          expiresAt: stamp + 60n,
        })
      expect(
        await consumeDelegationClaim(tenantId, 'expired-hash', stamp + 60n)
      ).toBeNull()
      await prisma.execution.update({
        where: { id: execution.id },
        data: { status: 'completed' },
      })
      expect(
        await consumeDelegationClaim(tenantId, 'terminal-hash', stamp)
      ).toBeNull()
    })

    it('explicitly adopts v2 without changing legacy preferences or old Run snapshots', async () => {
      await prisma.projectDevelopmentPolicy.update({
        where: { projectId },
        data: {
          policyVersion: 1,
          trackingMode: 'light',
          reportPolicy: 'delegated-only',
          docsImpactPolicy: 'ask-on-change',
          reconciliationPolicy: 'recommended',
        },
      })
      const legacy = data(
        await runs.createRun(organizationId, issueId, {
          title: 'Legacy policy attempt',
        })
      ).run
      const adopted = data(
        await adoptTrackingPolicyVersion(organizationId, projectId, 2)
      )
      expect(adopted).toMatchObject({
        policyVersion: 2,
        trackingMode: 'light',
        reportPolicy: 'delegated-only',
        docsImpactPolicy: 'ask-on-change',
        reconciliationPolicy: 'required',
      })
      const fresh = data(
        await runs.createRun(organizationId, issueId, {
          title: 'Adopted policy attempt',
        })
      ).run
      expect(fresh.trackingPolicySnapshot?.version).toBe(2)
      expect(fresh.trackingPolicySnapshot?.reconciliationPolicy).toBe(
        'required'
      )
      expect(
        data(await runs.retrieveRun(organizationId, legacy.id))
          .trackingPolicySnapshot?.version
      ).toBe(1)
    })

    it('freezes each Run policy while project preferences change', async () => {
      data(
        await updateDevelopmentPolicy(organizationId, projectId, {
          trackingMode: 'light',
          planPolicy: 'on-demand',
          reportPolicy: 'delegated-only',
          docsImpactPolicy: 'ask-on-change',
          reconciliationPolicy: 'recommended',
        })
      )
      const light = data(
        await runs.createRun(organizationId, issueId, {
          title: 'Light policy attempt',
        })
      ).run
      data(
        await updateDevelopmentPolicy(organizationId, projectId, {
          trackingMode: 'strict',
          planPolicy: 'required',
          reportPolicy: 'all-executions',
          verificationPolicy: 'required',
          docsImpactPolicy: 'required',
          reconciliationPolicy: 'required',
        })
      )
      const strict = data(
        await runs.createRun(organizationId, issueId, {
          title: 'Strict policy attempt',
        })
      ).run
      expect(
        data(await runs.retrieveRun(organizationId, light.id))
          .trackingPolicySnapshot
      ).toEqual(light.trackingPolicySnapshot)
      expect(light.trackingPolicySnapshot?.trackingMode).toBe('light')
      expect(strict.trackingPolicySnapshot?.trackingMode).toBe('strict')
      const lightContext = data(
        await getCompactRunContext(organizationId, light.id)
      )
      expect(
        lightContext.trackingHealth.requirements.find(
          (item) => item.kind === 'plan'
        )?.state
      ).toBe('not-required')
      const strictContext = data(
        await getCompactRunContext(organizationId, strict.id)
      )
      expect(
        strictContext.trackingHealth.requirements.find(
          (item) => item.kind === 'plan'
        )?.state
      ).toBe('missing')
    })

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
      expect(losers[0]?.error?.code).toBe('projects/plan-revision-conflict')
      expect(
        await prisma.plan.count({
          where: { tenantId, status: 'active' },
        })
      ).toBe(1)
      expect(await prisma.planRevision.count({ where: { tenantId } })).toBe(1)
      const wrongIssue = await createIssueFixture({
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
        await prisma.plan.count({
          where: {
            tenantId,
            links: {
              some: {
                targetType: 'issue',
                targetId: wrongIssue.id,
                relation: 'plans',
              },
            },
          },
        })
      ).toBe(0)
      expect(
        (
          await runs.updateRun(organizationId, runId, {
            planId: randomUUID(),
            planRevisionId: randomUUID(),
          })
        ).error
      ).not.toBeNull()
    })

    it('pins the active Issue Plan revision to its Run', async () => {
      const plan = data(
        await plans.upsertIssuePlan(organizationId, issueId, {
          title: 'Run approach',
          bodyMarkdown: 'Implement the Issue safely.',
          status: 'active',
        })
      )

      const updated = data(
        await runs.updateRun(organizationId, runId, {
          planId: plan.id,
          planRevisionId: plan.revisionId,
          expectedCurrentRevisionId: null,
          planAdoptionReason: 'Pin the current Issue Plan before work.',
        })
      )

      expect(updated).toMatchObject({
        planId: plan.id,
        planRevisionId: plan.revisionId,
      })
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

    it('closes ordinary Steps while preserving unfinished Tasks on partial termination', async () => {
      data(
        await plans.upsertPlan(organizationId, runId, {
          bodyMarkdown: 'Direct plan',
        })
      )
      data(
        await goals.createStep(organizationId, runId, {
          key: 'build',
          title: 'Build',
          kind: 'gate',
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
      await admitExecution(session.id, execution.id)
      data(
        await reports.createExecutionReport(organizationId, execution.id, {
          kind: 'implementation',
          status: 'final',
          result: 'completed',
          bodyMarkdown: 'Direct result',
          title: 'Done',
        })
      )
      data(
        await executions.updateExecution(organizationId, execution.id, {
          status: 'completed',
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
      const completed = data(
        await runs.completeRun(
          organizationId,
          runId,
          {
            result: 'partial',
            completionSummary:
              'Implementation attempt finished; Step and Task follow-up remains.',
          },
          'user'
        )
      )
      expect(completed.status).toBe('completed')
      expect(completed.result).toBe('partial')
      const context = data(await getCompactRunContext(organizationId, runId))
      expect(context.lifecycle.canTerminate).toBe(false)
      expect(
        context.trackingHealth.requirements.find(
          (item) => item.kind === 'steps'
        )?.state
      ).toBe('satisfied')
      expect(
        context.trackingHealth.requirements.find(
          (item) => item.kind === 'tasks'
        )?.state
      ).toBe('pending')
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
      const orchestratorSession = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'codex-orchestrator',
        })
      ).session
      const parent = data(
        await executions.createExecution(organizationId, runId, {
          role: 'orchestrator',
          harnessSessionId: orchestratorSession.id,
        })
      )
      const brief = data(
        await goals.createBrief(organizationId, runId, {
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
      await admitExecution(orchestratorSession.id, parent.id)
      await admitExecution(session.id, child.id)
      for (const execution of [child, parent]) {
        data(
          await reports.createExecutionReport(organizationId, execution.id, {
            kind:
              execution.id === parent.id ? 'orchestration' : 'implementation',
            status: 'final',
            result: 'completed',
            bodyMarkdown: 'Scoped result',
          })
        )
        data(
          await executions.updateExecution(organizationId, execution.id, {
            status: 'completed',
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
      expect(
        data(
          await runs.completeRun(
            organizationId,
            runId,
            {
              result: 'completed',
              completionSummary:
                'Delegated implementation completed and verified.',
            },
            'user'
          )
        ).status
      ).toBe('completed')
      expect(
        data(await goals.retrieveBrief(organizationId, brief.id)).status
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
        await prisma.execution.findMany({ where: { tenantId, runId } })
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

    it('serializes result creation against completion without terminal-run active goals', async () => {
      data(await runs.updateRun(organizationId, runId, { status: 'verifying' }))
      const [completion, result] = await Promise.all([
        runs.completeRun(
          organizationId,
          runId,
          {
            result: 'partial',
            completionSummary: 'Run completion raced with step creation.',
          },
          'user'
        ),
        goals.createStep(organizationId, runId, {
          key: 'concurrent',
          title: 'Concurrent result',
          kind: 'gate',
          status: 'running',
        }),
      ])
      expect(completion.data).not.toBeNull()
      if (result.error)
        expect(result.error?.code).toBe('projects/run-immutable')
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
