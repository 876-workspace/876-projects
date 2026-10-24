import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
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
import * as reports from '../delivery.report-service.js'
import * as milestones from '../delivery.plan-service.js'
import * as tasks from '../../run-tasks/index.js'
import * as sessions from '../../harness-sessions/index.js'
import { claimPresence } from '../../harness-sessions/harness-session.repository.js'
import {
  getCompactRunContext,
  getRunContext,
} from '../delivery.context-service.js'
import { reconcile } from '../../software/software.reconcile.js'
import { applyDocsOperation } from '../../docs/docs.apply.js'
import { publishDraft } from '../../docs/docs.revisions.js'
import { taskLifecycleTimestamps } from '../../run-tasks/run-task.lifecycle.js'
import {
  ingestNativeChecklist,
  listNativeChecklists,
} from '../../run-tasks/native-checklist.service.js'
import { listActiveWork } from '../delivery.active-service.js'
import { canMerge } from '@876/projects/contracts'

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
      if (sessionId !== null) {
        await claimPresence(
          tenantId,
          sessionId,
          executionId,
          'foundation-lease',
          BigInt(now)
        )
      }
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
      await prisma.nativeChecklistSnapshot.deleteMany({ where: { tenantId } })
      await prisma.workAuthorizationEvent.deleteMany({ where: { tenantId } })
      await prisma.harnessSession.deleteMany({ where: { tenantId } })
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)

    it('persists isolated authorization and projects raw Muse todos without semantic pollution', async () => {
      data(
        await updateDevelopmentPolicy(organizationId, projectId, {
          nativeTaskSync: true,
        })
      )
      const a = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'muse-code',
          externalSessionId: 'native-a',
        })
      ).session
      const b = data(
        await sessions.createOrResumeSession(organizationId, {
          projectId,
          harnessKey: 'muse-code',
          externalSessionId: 'native-b',
        })
      ).session
      const evidence = {
        issueId,
        sourceRef: 'initial',
        authorizedActions: ['implement', 'integrate'] as const,
        prohibitions: ['merge'],
        evidenceQuote: 'Implement and open the PR; do not merge.',
        source: 'user' as const,
      }
      data(
        await sessions.recordAuthorization(organizationId, a.id, {
          ...evidence,
          authorizedActions: [...evidence.authorizedActions],
        })
      )
      data(
        await sessions.recordAuthorization(organizationId, b.id, {
          ...evidence,
          authorizedActions: ['record'],
          prohibitions: [],
        })
      )
      data(
        await sessions.recordAuthorization(organizationId, a.id, {
          ...evidence,
          sourceRef: 'fix',
          authorizedActions: ['fix'],
          prohibitions: [],
        })
      )
      const permission = data(
        await sessions.currentAuthorization(organizationId, a.id, issueId)
      ).permission
      expect(canMerge(permission)).toBe(false)
      expect(
        data(await sessions.currentAuthorization(organizationId, b.id, issueId))
          .permission.authorizedActions
      ).toEqual(['record'])
      expect(
        data(await sessions.currentAuthorization(organizationId, a.id, issueId))
          .permission
      ).toEqual(permission)
      const invalid = await tasks.createTask(organizationId, issueId, {
        title: 'Implement phase 1: authorization',
        runId,
      })
      expect(invalid.error?.code).toBe('projects/task-structural-wrapper')
      expect(await prisma.runTask.count({ where: { issueId } })).toBe(0)
      data(
        await ingestNativeChecklist(organizationId, runId, {
          source: {
            harnessKey: 'muse-code',
            sessionId: a.id,
            listId: `native-todos:${runId}`,
          },
          revision: 1,
          tasks: [
            {
              externalTaskId: 'bad',
              title: 'Implement phase 1: authorization',
              taskClass: 'work',
            },
            {
              externalTaskId: 'system',
              title: 'Verify Live presence',
              taskClass: 'work',
            },
            {
              externalTaskId: 'work',
              title: 'Map Muse events',
              activeForm: 'Mapping Muse events',
              content: 'Map Muse events',
              status: 'in-progress',
              taskClass: 'work',
            },
          ],
        })
      )
      const semantic = data(await tasks.listRunTasks(organizationId, runId))
      expect(semantic).toHaveLength(1)
      expect(semantic[0]).toMatchObject({
        title: 'Map Muse events',
        activeForm: 'Mapping Muse events',
        content: 'Map Muse events',
        taskClass: 'work',
      })
      const raw = data(await listNativeChecklists(organizationId, runId))
      expect(raw[0]?.syncStatus).toBe('synced')
      expect(raw[0]?.items).toEqual([
        expect.objectContaining({
          title: 'Implement phase 1: authorization',
          headlineEligible: false,
        }),
        expect.objectContaining({
          title: 'Verify Live presence',
          effectiveTaskClass: 'system',
          headlineEligible: false,
        }),
        expect.objectContaining({
          title: 'Map Muse events',
          headlineEligible: true,
        }),
      ])
      const active = data(
        await listActiveWork(organizationId, { limit: 25 })
      ).items.find((work) => work.issue.id === issueId)
      expect(active?.taskCounts).toMatchObject({ total: 1, inProgress: 1 })
      expect(active?.taskPreview?.current[0]?.activeForm).toBe(
        'Mapping Muse events'
      )
      data(
        await sessions.recordAuthorization(organizationId, a.id, {
          ...evidence,
          sourceRef: 'merge',
          authorizedActions: ['integrate'],
          prohibitions: [],
          liftProhibitions: ['merge'],
        })
      )
      expect(
        canMerge(
          data(
            await sessions.currentAuthorization(organizationId, a.id, issueId)
          ).permission
        )
      ).toBe(true)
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

    it('repairs tracking after terminal completion without reopening the Run', async () => {
      data(
        await plans.upsertPlan(organizationId, runId, {
          bodyMarkdown:
            'Assess the requested change locally; reconcile repository state when available.',
        })
      )
      // Simulate reconciliation being unavailable: no reconciliation write
      // occurs until after the implementation has ended.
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
          rawModelIdentifier: 'local-pilot',
        })
      )
      await admitExecution(session.id, execution.id)
      // Reports are claims from admitted executions: submit the final report
      // before terminalizing the worker.
      data(
        await reports.createExecutionReport(organizationId, execution.id, {
          kind: 'implementation',
          status: 'final',
          result: 'completed',
          bodyMarkdown: 'No source changes required.',
          title: 'Local pilot',
        })
      )
      data(
        await executions.updateExecution(organizationId, execution.id, {
          status: 'completed',
        })
      )
      data(
        await executions.createCheck(organizationId, runId, {
          name: 'Local assessment',
          kind: 'manual-review',
          status: 'passed',
        })
      )
      data(await runs.updateRun(organizationId, runId, { status: 'verifying' }))
      const completed = data(
        await runs.completeRun(
          organizationId,
          runId,
          {
            result: 'completed',
            completionSummary:
              'No repository changes; reconciliation deferred.',
          },
          'user'
        )
      )
      const sessionBefore = await prisma.harnessSession.findUniqueOrThrow({
        where: { id: session.id },
      })
      // Attributed verification requires a currently admitted author, and the
      // terminalized worker no longer qualifies; the delayed manual check is
      // therefore unattributed. The heartbeat must still not move.
      data(
        await executions.createCheck(organizationId, runId, {
          name: 'Delayed verification',
          kind: 'manual-review',
          status: 'passed',
        })
      )
      const sessionAfter = await prisma.harnessSession.findUniqueOrThrow({
        where: { id: session.id },
      })
      expect(sessionAfter.lastSeenAt).toBe(sessionBefore.lastSeenAt)
      const before = data(await getCompactRunContext(organizationId, runId))
      expect(before.trackingHealth.status).toBe('attention-required')
      expect(
        before.trackingHealth.requirements.find(
          (item) => item.kind === 'reconciliation'
        )?.state
      ).toBe('missing')
      expect(
        before.executions.filter(
          (item) => item.status === 'running' || item.status === 'queued'
        )
      ).toHaveLength(0)
      data(
        await reconcile(organizationId, projectId, {
          runId,
          executionId: execution.id,
          sourceRef: `local-pilot:${runId}`,
          changes: [],
          entities: [],
          contracts: [],
          behavioralHints: [],
        })
      )
      const after = data(await getCompactRunContext(organizationId, runId))
      expect(after.run.status).toBe('completed')
      expect(
        Number(
          (
            await prisma.run.findUniqueOrThrow({
              where: { id: runId },
            })
          ).completedAt
        )
      ).toBe(completed.completedAt)
      expect(
        after.trackingHealth.requirements.filter(
          (item) => item.state !== 'satisfied' && item.state !== 'not-required'
        )
      ).toEqual([])
      expect(after.trackingHealth.status).toBe('complete')
      const entity = await prisma.softwareEntity.create({
        data: {
          id: generateId('softwareEntity'),
          tenantId,
          projectId,
          key: 'pilot-feature',
          name: 'Pilot feature',
          kind: 'feature',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const binding = await prisma.softwareBinding.create({
        data: {
          id: generateId('softwareBinding'),
          tenantId,
          repositoryId: null,
          kind: 'path',
          locator: 'apps/pilot',
          identityKey: `pilot-${randomUUID()}`,
          contractFingerprint: 'fp1:text:old',
          fingerprintType: 'text',
          createdAt: stamp,
        },
      })
      await prisma.softwareBindingLink.create({
        data: {
          id: generateId('softwareBindingLink'),
          tenantId,
          projectId,
          bindingId: binding.id,
          ownerType: 'software-entity',
          ownerId: entity.id,
          role: 'implementation',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      // A moved contract with no Docs update opens a Tier 1 obligation and
      // fails Docs health; the agent cannot declare it away.
      const impacted = data(
        await reconcile(organizationId, projectId, {
          runId,
          executionId: execution.id,
          sourceRef: `pilot-impact:${runId}`,
          changes: [],
          entities: [
            {
              entityRef: entity.id,
              relation: 'touched' as const,
              rereadPaths: [],
            },
          ],
          contracts: [
            {
              path: 'apps/pilot/feature.ts',
              type: 'text',
              fingerprint: 'fp1:text:new',
            },
          ],
          behavioralHints: [],
        })
      )
      expect(impacted.docsHealth).toBe('failing')
      expect(impacted.obligations?.open).toBe(1)
      expect(
        data(await getCompactRunContext(organizationId, runId)).trackingHealth
          .status
      ).toBe('attention-required')
      // Repair through docs_apply, then re-reconcile to verified clean.
      const patched = data(
        await applyDocsOperation(organizationId, projectId, {
          operation: 'patch',
          createPage: {
            key: 'pilot-feature',
            title: 'Pilot feature',
            summary: 'Pilot feature inputs, outputs, and access requirements.',
            entityId: entity.id,
            mode: 'reference',
            audience: 'developer',
            visibility: 'internal',
          },
          sections: [
            {
              key: 'reference',
              title: 'Reference',
              order: 1,
              owner: 'authored',
              bodyMarkdown: 'Reference repaired after implementation ended.',
              contentFormat: 'markdown',
            },
          ],
          runId,
          executionId: execution.id,
          draftedBy: { kind: 'execution', id: execution.id },
        })
      )
      expect(patched.operation).toBe('patch')
      if (patched.operation !== 'patch') throw new Error('expected patch')
      // Post-merge satisfaction requires an actual publication: the run may
      // accept the addressed draft, but the touched concept's documentation
      // debt only closes when the draft publishes.
      data(
        await publishDraft(organizationId, projectId, patched.revisionId, {
          mergeRevision: `foundation-merge-${runId}`,
        })
      )
      const repairedHealth = data(
        await reconcile(organizationId, projectId, {
          runId,
          executionId: execution.id,
          sourceRef: `pilot-repaired:${runId}`,
          changes: [],
          // The repair reconciliation re-attests the touched concept so the
          // per-concept Docs link refreshes against the published state;
          // without it the run-level health cleans while the touched-concept
          // tracking debt stays visible.
          entities: [
            {
              entityRef: entity.id,
              relation: 'touched' as const,
              rereadPaths: [],
            },
          ],
          contracts: [
            {
              path: 'apps/pilot/feature.ts',
              type: 'text',
              fingerprint: 'fp1:text:new',
            },
          ],
          behavioralHints: [],
        })
      )
      expect(repairedHealth.docsHealth).toBe('clean')
      const obligation = await prisma.docsObligation.findFirstOrThrow({
        where: { tenantId, projectId, runId },
      })
      const repaired = data(await runs.retrieveRun(organizationId, runId))
      expect(repaired.documentationEvidence).toEqual([
        {
          docsRevisionId: patched.revisionId,
          pageId: patched.pageId,
          entityId: entity.id,
          obligationId: obligation.id,
        },
      ])
      expect(repaired.completedAt).toBe(completed.completedAt)
      const fullContext = runContextSchema.parse(
        data(await getRunContext(organizationId, runId))
      )
      expect(fullContext.trackingHealth.status).toBe('complete')
      expect(fullContext.verification.failedChecks).toEqual([])
      expect(
        compactRunContextSchema.parse(
          data(await getCompactRunContext(organizationId, runId))
        ).trackingHealth.status
      ).toBe('complete')
      expect(
        data(await getCompactRunContext(organizationId, runId)).trackingHealth
          .status
      ).toBe('complete')
      expect(
        after.trackingHealth.requirements.find(
          (item) => item.kind === 'reconciliation'
        )?.state
      ).toBe('satisfied')
      expect(
        after.executions.filter(
          (item) => item.status === 'running' || item.status === 'queued'
        )
      ).toHaveLength(0)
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
      expect(await prisma.runTask.count({ where: { tenantId } })).toBe(2)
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
        await prisma.runTaskAttempt.count({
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
        await prisma.runTaskAttempt.count({
          where: { tenantId, runId, status: 'completed' },
        })
      ).toBe(200)
      expect(await prisma.runTask.count({ where: { tenantId } })).toBe(200)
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
      await prisma.runTask.update({
        where: { id: manual.id },
        data: { origin: 'projects' },
      })
      await prisma.runTaskSyncLink.create({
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

    it('closes ordinary Steps while preserving unfinished Tasks on partial termination', async () => {
      data(
        await plans.upsertPlan(organizationId, runId, {
          bodyMarkdown: 'Direct plan',
        })
      )
      data(
        await milestones.createStep(organizationId, runId, {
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
        await milestones.createBrief(organizationId, runId, {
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
        data(await milestones.retrieveBrief(organizationId, brief.id)).status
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

    it('serializes result creation against completion without terminal-run active milestones', async () => {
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
        milestones.createStep(organizationId, runId, {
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
