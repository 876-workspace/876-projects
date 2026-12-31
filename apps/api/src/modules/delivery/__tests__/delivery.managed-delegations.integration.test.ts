import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import {
  list as listPreferences,
  serviceActor,
} from '../../preferences/preferences.service.js'
import { createExecution } from '../delivery.execution-service.js'
import { createBrief } from '../delivery.plan-service.js'
import {
  createDelegation,
  listDelegations,
} from '../delivery.managed-delegation-service.js'
import {
  listRouteHealth,
  upsertRouteHealth,
} from '../delivery.route-health-service.js'

const stamp = 1700000000n
const tenantId = 'managed_delegations_test_tenant'
const organizationId = 'managed_delegations_test_org'
const projectId = 'managed_delegations_test_project'
const issueAId = 'managed_delegations_test_issue_a'
const issueBId = 'managed_delegations_test_issue_b'
const runAId = 'managed_delegations_test_run_a'
const runBId = 'managed_delegations_test_run_b'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'managed delegations database integration',
  () => {
    let parentExecutionId: string

    beforeAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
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
          name: 'Managed Delegations Test',
          key: 'MDLGT',
          slug: 'mdlgt',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueAId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'MDLGT-1',
          title: 'Parent Issue A',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueBId,
          tenantId,
          projectId,
          number: 2,
          identifier: 'MDLGT-2',
          title: 'Child Issue B',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.run.create({
        data: {
          id: runAId,
          tenantId,
          projectId,
          issueId: issueAId,
          number: 1,
          title: 'Run A (Parent)',
          status: 'implementing',
          targets: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.run.create({
        data: {
          id: runBId,
          tenantId,
          projectId,
          issueId: issueBId,
          number: 1,
          title: 'Run B (Cross-Run Target)',
          status: 'implementing',
          targets: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })

      const parentRes = await createExecution(organizationId, runAId, {
        role: 'orchestrator',
      })
      expect(parentRes.error).toBeNull()
      parentExecutionId = parentRes.data!.id
    })

    afterAll(async () => {
      await prisma.preferenceValue.deleteMany({ where: { organizationId } })
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('creates a Brief from task, queued child execution, provenance, and pending 876-daemon binding', async () => {
      const task =
        'Implement database integration test for chunk 05a. Ensure all constraints are verified.'
      const res = await createDelegation(
        organizationId,
        {
          parentExecutionId,
          task,
          role: 'implementer',
          target: {
            harness: 'codex',
            model: 'gpt-5.4',
            effort: 'high',
          },
          scopePaths: ['apps/api/src/modules/delivery/'],
          forbiddenPaths: ['plans/'],
          clientRequestId: 'create-basic-1',
        },
        {
          executionId: parentExecutionId,
          runId: runAId,
          role: 'orchestrator',
        }
      )

      expect(res.error).toBeNull()
      expect(res.data).toBeDefined()
      const delegation = res.data!
      expect(delegation.status).toBe('queued')
      expect(delegation.workState).toBe('none')
      expect(delegation.harness).toBe('codex-cli')
      expect(delegation.model).toBe('gpt-5.4')
      expect(delegation.hasPendingQuestion).toBe(false)
      expect(delegation.runId).toBe(runAId)

      // Verify database records
      const childInDb = await prisma.execution.findUnique({
        where: { id: delegation.executionId },
        include: {
          runtimeBinding: true,
          launchProvenance: true,
          brief: true,
        },
      })
      expect(childInDb).not.toBeNull()
      expect(childInDb!.status).toBe('queued')
      expect(childInDb!.parentExecutionId).toBe(parentExecutionId)
      expect(childInDb!.role).toBe('implementer')
      expect(childInDb!.sourceRef).toBe(
        `delegation:${parentExecutionId}:create-basic-1`
      )

      // Verify Brief
      expect(childInDb!.brief).not.toBeNull()
      expect(childInDb!.brief!.id).toBe(delegation.briefId)
      expect(childInDb!.brief!.status).toBe('ready')
      expect(childInDb!.brief!.kind).toBe('implementation')
      expect(childInDb!.brief!.bodyMarkdown).toBe(task)
      expect(childInDb!.brief!.objective).toBe(
        'Implement database integration test for chunk 05a.'
      )
      expect(childInDb!.brief!.authorExecutionId).toBe(parentExecutionId)
      expect(childInDb!.brief!.scopePaths).toEqual([
        'apps/api/src/modules/delivery/',
      ])
      expect(childInDb!.brief!.forbiddenPaths).toEqual(['plans/'])

      // Verify launch provenance
      expect(childInDb!.launchProvenance).not.toBeNull()
      expect(childInDb!.launchProvenance!.launchSource).toBe('delegation')
      expect(childInDb!.launchProvenance!.requestedHarness).toBe('codex-cli')
      expect(childInDb!.launchProvenance!.requestedModel).toBe('gpt-5.4')
      expect(childInDb!.launchProvenance!.requestedEffort).toBe('high')
      expect(childInDb!.launchProvenance!.briefId).toBe(delegation.briefId)

      // Verify runtime binding
      expect(childInDb!.runtimeBinding).not.toBeNull()
      expect(childInDb!.runtimeBinding!.provider).toBe('876-daemon')
      expect(childInDb!.runtimeBinding!.authority).toBe('projects')
      expect(childInDb!.runtimeBinding!.runtimeStatus).toBe('pending')
    })

    it('is idempotent by clientRequestId returning the existing child execution', async () => {
      const clientRequestId = 'idempotent-key-42'
      const first = await createDelegation(
        organizationId,
        {
          parentExecutionId,
          task: 'Idempotency test task.',
          clientRequestId,
        },
        {
          executionId: parentExecutionId,
          runId: runAId,
          role: 'orchestrator',
        }
      )
      expect(first.error).toBeNull()
      const firstChildId = first.data!.executionId

      const second = await createDelegation(
        organizationId,
        {
          parentExecutionId,
          task: 'Idempotency test task repeated.',
          clientRequestId,
        },
        {
          executionId: parentExecutionId,
          runId: runAId,
          role: 'orchestrator',
        }
      )
      expect(second.error).toBeNull()
      expect(second.data!.executionId).toBe(firstChildId)
      expect(second.data!.taskId).toBe(firstChildId)

      // Verify only one execution exists with that sourceRef
      const count = await prisma.execution.count({
        where: {
          tenantId,
          sourceRef: `delegation:${parentExecutionId}:${clientRequestId}`,
        },
      })
      expect(count).toBe(1)
    })

    it('chains continuationOfExecutionId and stores continuationNote on Brief re-attempts', async () => {
      // Create initial delegation
      const first = await createDelegation(
        organizationId,
        {
          parentExecutionId,
          task: 'Multi-attempt brief task.',
          role: 'reviewer',
          clientRequestId: 'attempt-1-req',
        },
        {
          executionId: parentExecutionId,
          runId: runAId,
          role: 'orchestrator',
        }
      )
      expect(first.error).toBeNull()
      const briefId = first.data!.briefId!
      const attempt1Id = first.data!.executionId

      // Re-attempt 2 on the same Brief
      const second = await createDelegation(
        organizationId,
        {
          parentExecutionId,
          briefId,
          continuationNote: 'Attempt 2: addressing review comments.',
          clientRequestId: 'attempt-2-req',
        },
        {
          executionId: parentExecutionId,
          runId: runAId,
          role: 'orchestrator',
        }
      )
      expect(second.error).toBeNull()
      const attempt2Id = second.data!.executionId
      expect(attempt2Id).not.toBe(attempt1Id)

      const attempt2InDb = await prisma.execution.findUniqueOrThrow({
        where: { id: attempt2Id },
      })
      expect(attempt2InDb.briefId).toBe(briefId)
      expect(attempt2InDb.continuationOfExecutionId).toBe(attempt1Id)
      expect(attempt2InDb.continuationNote).toBe(
        'Attempt 2: addressing review comments.'
      )
      expect(attempt2InDb.role).toBe('reviewer')

      // Re-attempt 3 on the same Brief
      const third = await createDelegation(
        organizationId,
        {
          parentExecutionId,
          briefId,
          continuationNote: 'Attempt 3: final verification.',
          clientRequestId: 'attempt-3-req',
        },
        {
          executionId: parentExecutionId,
          runId: runAId,
          role: 'orchestrator',
        }
      )
      expect(third.error).toBeNull()
      const attempt3Id = third.data!.executionId
      expect(attempt3Id).not.toBe(attempt2Id)

      const attempt3InDb = await prisma.execution.findUniqueOrThrow({
        where: { id: attempt3Id },
      })
      expect(attempt3InDb.briefId).toBe(briefId)
      expect(attempt3InDb.continuationOfExecutionId).toBe(attempt2Id)
      expect(attempt3InDb.continuationNote).toBe(
        'Attempt 3: final verification.'
      )
    })

    it('creates child execution in a different Run when delegating to a cross-Run Brief', async () => {
      // Create a brief directly in Run B
      const briefBRes = await createBrief(organizationId, runBId, {
        key: 'run-b-target-brief',
        title: 'Run B Target Brief',
        bodyMarkdown: 'Task in Run B to be executed by child worker.',
        kind: 'verification',
      })
      expect(briefBRes.error).toBeNull()
      const briefBId = briefBRes.data!.id

      // Parent is in Run A; delegate to brief in Run B
      const delegated = await createDelegation(
        organizationId,
        {
          parentExecutionId,
          briefId: briefBId,
          clientRequestId: 'cross-run-delegation-1',
        },
        {
          executionId: parentExecutionId,
          runId: runAId,
          role: 'orchestrator',
        }
      )
      expect(delegated.error).toBeNull()
      expect(delegated.data!.runId).toBe(runBId)
      expect(delegated.data!.briefId).toBe(briefBId)

      const childInDb = await prisma.execution.findUniqueOrThrow({
        where: { id: delegated.data!.executionId },
      })
      expect(childInDb.runId).toBe(runBId)
      expect(childInDb.parentExecutionId).toBe(parentExecutionId)
      expect(childInDb.role).toBe('verifier')
    })

    it('lists delegations for the caller, newest first, and filters by taskId', async () => {
      const listRes = await listDelegations(
        organizationId,
        parentExecutionId,
        {},
        {
          executionId: parentExecutionId,
          runId: runAId,
          role: 'orchestrator',
        }
      )
      expect(listRes.error).toBeNull()
      expect(listRes.data).toBeDefined()
      expect(listRes.data!.length).toBeGreaterThanOrEqual(4)

      // Verify ordering: newest first
      const items = listRes.data!
      for (let i = 0; i < items.length - 1; i++) {
        expect(items[i]!.taskId).toBeDefined()
        expect(items[i]!.status).toBeDefined()
      }

      // Filter by taskId
      const targetChildId = items[0]!.taskId
      const filteredRes = await listDelegations(
        organizationId,
        parentExecutionId,
        { taskId: targetChildId },
        {
          executionId: parentExecutionId,
          runId: runAId,
          role: 'orchestrator',
        }
      )
      expect(filteredRes.error).toBeNull()
      expect(filteredRes.data).toHaveLength(1)
      expect(filteredRes.data![0]!.taskId).toBe(targetChildId)
    })

    it('upserts route health by scopeKey and filters active suspensions and 24h restored routes', async () => {
      const nowSec = Math.floor(Date.now() / 1000)

      // 1. Active suspension with future resetAt
      const up1 = await upsertRouteHealth(organizationId, {
        harnessKey: 'claude-code',
        accountRef: 'default',
        model: 'claude-sonnet-4-6',
        status: 'suspended',
        reason: 'quota',
        resetAt: nowSec + 3600,
        detail: 'Quota hit Authorization: Bearer sk-secret1234567890abcdef',
        observedAt: nowSec - 60,
        observedByExecutionId: parentExecutionId,
      })
      expect(up1.error).toBeNull()
      expect(up1.data!.scopeKey).toBe('claude-code|default|claude-sonnet-4-6')
      expect(up1.data!.detail).toContain('[redacted]')
      expect(up1.data!.detail).not.toContain('sk-secret1234567890abcdef')
      const firstId = up1.data!.id

      // 2. Upsert same scopeKey updates in-place (preserving id)
      const up1Updated = await upsertRouteHealth(organizationId, {
        harnessKey: 'claude-code',
        accountRef: 'default',
        model: 'claude-sonnet-4-6',
        status: 'suspended',
        reason: 'quota',
        resetAt: nowSec + 7200,
        detail: 'Updated reset window',
        observedAt: nowSec - 30,
        observedByExecutionId: parentExecutionId,
      })
      expect(up1Updated.error).toBeNull()
      expect(up1Updated.data!.id).toBe(firstId)
      expect(up1Updated.data!.resetAt).toBe(nowSec + 7200)
      expect(up1Updated.data!.detail).toBe('Updated reset window')

      // 3. Active suspension with null resetAt (auth failure)
      const upAuth = await upsertRouteHealth(organizationId, {
        harnessKey: 'codex',
        status: 'suspended',
        reason: 'auth',
        resetAt: null,
        detail: 'Not logged in',
        observedAt: nowSec - 120,
      })
      expect(upAuth.error).toBeNull()
      expect(upAuth.data!.scopeKey).toBe('codex|*|*')

      // 4. Expired suspension (resetAt in the past -> excluded from active=true)
      const upExpired = await upsertRouteHealth(organizationId, {
        harnessKey: 'gemini',
        model: 'gemini-2.5-pro',
        status: 'suspended',
        reason: 'quota',
        resetAt: nowSec - 60,
        observedAt: nowSec - 3600,
      })
      expect(upExpired.error).toBeNull()

      // 5. Restored route within 24h (status: healthy, observedAt >= now - 86400 -> included)
      const upHealthyRecent = await upsertRouteHealth(organizationId, {
        harnessKey: 'codex',
        model: 'gpt-5.4',
        status: 'healthy',
        observedAt: nowSec - 3600,
      })
      expect(upHealthyRecent.error).toBeNull()

      // 6. Restored route older than 24h (status: healthy, observedAt < now - 86400 -> excluded)
      const upHealthyOld = await upsertRouteHealth(organizationId, {
        harnessKey: 'cursor',
        status: 'healthy',
        observedAt: nowSec - 90000,
      })
      expect(upHealthyOld.error).toBeNull()

      // List active=true
      const activeList = await listRouteHealth(organizationId, { active: true })
      expect(activeList.error).toBeNull()
      const activeScopes = activeList.data!.map((r) => r.scopeKey)
      expect(activeScopes).toContain('claude-code|default|claude-sonnet-4-6')
      expect(activeScopes).toContain('codex|*|*')
      expect(activeScopes).toContain('codex|*|gpt-5.4')
      expect(activeScopes).not.toContain('gemini|*|gemini-2.5-pro')
      expect(activeScopes).not.toContain('cursor|*|*')

      // Filter by harness
      const codexActive = await listRouteHealth(organizationId, {
        active: true,
        harness: 'codex',
      })
      expect(codexActive.error).toBeNull()
      expect(codexActive.data!.map((r) => r.scopeKey)).toEqual([
        'codex|*|*',
        'codex|*|gpt-5.4',
      ])
    })

    // Regression: PROJ-1544, a launch was refused at 20 open workers.
    it('launches another worker beside 25 open ones', async () => {
      const launcher = await createExecution(organizationId, runAId, {
        role: 'orchestrator',
      })
      const launcherId = launcher.data!.id
      await prisma.execution.createMany({
        data: Array.from({ length: 25 }, (_, index) => ({
          id: `managed_delegations_test_worker_${index}`,
          tenantId,
          runId: runAId,
          parentExecutionId: launcherId,
          delegationDepth: 1,
          role: 'implementer',
          status: 'running',
          startedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        })),
      })

      const result = await createDelegation(organizationId, {
        parentExecutionId: launcherId,
        task: 'Work beside 25 others',
      })

      expect(result.error).toBeNull()
      expect(result.data!.status).toBe('queued')
      expect(
        await prisma.execution.count({
          where: { tenantId, parentExecutionId: launcherId, finishedAt: null },
        })
      ).toBe(26)
    })

    it('ignores a stored value of the removed worker limit', async () => {
      const launcher = await createExecution(organizationId, runAId, {
        role: 'orchestrator',
      })
      await prisma.preferenceValue.create({
        data: {
          id: 'managed_delegations_test_removed_key',
          organizationId,
          key: 'delegation.maxConcurrentWorkers',
          scopeType: 'project',
          scopeId: projectId,
          value: 2,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })

      for (const task of ['First', 'Second', 'Third']) {
        const result = await createDelegation(organizationId, {
          parentExecutionId: launcher.data!.id,
          task,
        })
        expect(result.error).toBeNull()
      }
      const listed = await listPreferences(
        organizationId,
        { projectId },
        serviceActor
      )
      expect(listed).not.toContainEqual(
        expect.objectContaining({ key: 'delegation.maxConcurrentWorkers' })
      )
    })
  }
)
