import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as tenants from '../../tenants/index.js'
import { getDraftContext } from '../draft-context.service.js'
import { createUpdate } from '../status-updates.service.js'

const orgId = 'org_draft_context_test'
const baseNow = Math.floor(Date.now() / 1000) - 3600
let tenantId = ''

async function cleanup() {
  const existing = await prisma.tenant.findFirst({
    where: { organizationId: orgId },
    select: { id: true },
  })
  if (!existing) return
  await prisma.reconciliationObligation.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.workItemDevelopmentLink.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.codePullRequest.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.projectRepository.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.repository.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.verification.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.issueAcceptanceCriterion.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.run.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.issueEvent.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.issue.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.goalEvent.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.goal.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.activityEvent.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.statusUpdate.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.initiativeProject.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.initiative.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.deployment.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.release.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.releaseUnit.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.softwareEntity.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.project.deleteMany({
    where: { tenantId: existing.id },
  })
  await prisma.tenant.deleteMany({
    where: { organizationId: orgId },
  })
}

describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'Evidence-backed draft context in PostgreSQL',
  () => {
    beforeAll(async () => {
      await cleanup()
      tenantId = (await tenants.ensure(orgId, { onboarding: true })).data!.id
    })

    afterAll(async () => {
      await cleanup()
    })

    it('returns status changes, date moves, health changes, runs, verifications, merged PRs, docs obligations, and progress delta with record ids and links for a Project and Initiative', async () => {
      const projectId = generateId('project')
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          name: 'Evidence Project',
          key: 'EVID',
          slug: 'evidence-project',
          status: 'active',
          health: 'on-track',
          createdAt: BigInt(baseNow - 1000),
          updatedAt: BigInt(baseNow - 1000),
        },
      })

      const states = await prisma.workflowState.findMany({
        where: { tenantId },
      })
      const startedState =
        states.find((s) => s.category === 'started') ?? states[0]!
      const completedState =
        states.find((s) => s.category === 'completed') ?? states[0]!

      const issueId = generateId('issue')
      await prisma.issue.create({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'EVID-1',
          title: 'Build draft context',
          status: startedState.key,
          workflowStateId: startedState.id,
          createdAt: BigInt(baseNow - 900),
          updatedAt: BigInt(baseNow - 900),
        },
      })

      // Publish an initial update so `lastUpdatePublishedAt` and `previous` progress snapshot are recorded
      const initialUpdate = await createUpdate(
        orgId,
        projectId,
        {
          health: 'on-track',
          body: 'Initial baseline update',
        },
        'project'
      )
      expect(initialUpdate.error).toBeNull()
      const sinceTs = initialUpdate.data!.publishedAt!

      // Transition issue to completed after the published update
      await prisma.issue.update({
        where: { id: issueId },
        data: {
          status: completedState.key,
          workflowStateId: completedState.id,
          completedAt: BigInt(sinceTs + 10),
          updatedAt: BigInt(sinceTs + 10),
        },
      })
      const statusEventId = generateId('issueEvent')
      const dateEventId = generateId('issueEvent')
      await prisma.issueEvent.createMany({
        data: [
          {
            id: statusEventId,
            tenantId,
            issueId,
            type: 'status-changed',
            fromValue: startedState.key,
            toValue: completedState.key,
            createdAt: BigInt(sinceTs + 10),
          },
          {
            id: dateEventId,
            tenantId,
            issueId,
            type: 'due-date-changed',
            fromValue: null,
            toValue: String(sinceTs + 86_400),
            createdAt: BigInt(sinceTs + 12),
          },
        ],
      })

      // Record a project health change and date move in ActivityEvent
      const healthEventId = generateId('activityEvent')
      const projDateEventId = generateId('activityEvent')
      await prisma.activityEvent.createMany({
        data: [
          {
            id: healthEventId,
            tenantId,
            actorType: 'user',
            actorId: 'usr_1',
            entityType: 'project',
            entityId: projectId,
            eventType: 'project.health_changed',
            metadata: { from: 'on-track', to: 'at-risk' },
            createdAt: BigInt(sinceTs + 15),
          },
          {
            id: projDateEventId,
            tenantId,
            actorType: 'user',
            actorId: 'usr_1',
            entityType: 'project',
            entityId: projectId,
            eventType: 'project.dates_changed',
            metadata: {
              field: 'targetDate',
              from: String(sinceTs + 100_000),
              to: String(sinceTs + 200_000),
            },
            createdAt: BigInt(sinceTs + 16),
          },
        ],
      })

      // Completed Run and Verification check + Acceptance criterion
      const runId = generateId('run')
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          targets: [],
          title: 'Run 1 for EVID-1',
          status: 'completed',
          result: 'succeeded',
          completionSummary: 'Implemented draft context endpoint',
          completedAt: BigInt(sinceTs + 20),
          createdAt: BigInt(sinceTs + 5),
          updatedAt: BigInt(sinceTs + 20),
        },
      })

      const checkId = generateId('verification')
      await prisma.verification.create({
        data: {
          id: checkId,
          tenantId,
          runId,
          name: 'vitest unit suite',
          kind: 'unit-test',
          status: 'passed',
          verifiedAt: BigInt(sinceTs + 18),
          createdAt: BigInt(sinceTs + 18),
          updatedAt: BigInt(sinceTs + 18),
        },
      })

      const criterionId = generateId('acceptanceCriterion')
      await prisma.issueAcceptanceCriterion.create({
        data: {
          id: criterionId,
          tenantId,
          issueId,
          description: 'Returns record ids and links on every item',
          status: 'passed',
          verifiedAt: BigInt(sinceTs + 19),
          createdAt: BigInt(sinceTs + 19),
          updatedAt: BigInt(sinceTs + 19),
        },
      })

      // Repository + Merged CodePullRequest linked to project
      const repoId = generateId('repository')
      await prisma.repository.create({
        data: {
          id: repoId,
          tenantId,
          name: '876/projects',
          createdAt: BigInt(sinceTs),
          updatedAt: BigInt(sinceTs),
        },
      })
      await prisma.projectRepository.create({
        data: {
          id: generateId('projectRepository'),
          tenantId,
          projectId,
          repositoryId: repoId,
          createdAt: BigInt(sinceTs),
          updatedAt: BigInt(sinceTs),
        },
      })
      const prId = generateId('codePullRequest')
      await prisma.codePullRequest.create({
        data: {
          id: prId,
          tenantId,
          repositoryId: repoId,
          number: 42,
          url: 'https://github.com/876/projects/pull/42',
          title: 'feat: evidence-backed draft context',
          state: 'merged',
          lastEventAt: BigInt(sinceTs + 25),
          mergedAt: BigInt(sinceTs + 25),
          createdAt: BigInt(sinceTs + 10),
          updatedAt: BigInt(sinceTs + 25),
        },
      })

      // Docs ReconciliationObligation
      const obligationId = generateId('reconciliationObligation')
      await prisma.reconciliationObligation.create({
        data: {
          id: obligationId,
          tenantId,
          organizationId: orgId,
          projectId,
          runId,
          sourceRef: 'run-complete:1',
          fingerprint: 'fp_1',
          payload: {},
          status: 'fulfilled',
          nextAttemptAt: BigInt(sinceTs + 30),
          createdAt: BigInt(sinceTs + 22),
          updatedAt: BigInt(sinceTs + 30),
        },
      })

      // Released Release + succeeded production Deployment with approved headline
      const entityId = generateId('softwareEntity')
      await prisma.softwareEntity.create({
        data: {
          id: entityId,
          tenantId,
          projectId,
          key: 'evid-web',
          name: 'Evidence Web',
          kind: 'application',
          createdAt: BigInt(sinceTs),
          updatedAt: BigInt(sinceTs),
        },
      })
      const unitId = generateId('releaseUnit')
      await prisma.releaseUnit.create({
        data: {
          id: unitId,
          tenantId,
          projectId,
          softwareEntityId: entityId,
          tagPrefix: 'evid-web',
          createdAt: BigInt(sinceTs),
          updatedAt: BigInt(sinceTs),
        },
      })
      const releaseId = generateId('release')
      await prisma.release.create({
        data: {
          id: releaseId,
          tenantId,
          projectId,
          releaseUnitId: unitId,
          name: 'evid-web 1.2.0',
          version: '1.2.0',
          channel: 'stable',
          status: 'released',
          notes: {
            public: {
              state: 'approved',
              headline: 'Evidence dashboard shipped',
              body: 'Evidence dashboard is now available.',
            },
          },
          releasedAt: BigInt(sinceTs + 35),
          createdAt: BigInt(sinceTs + 30),
          updatedAt: BigInt(sinceTs + 35),
        },
      })
      const deploymentId = generateId('deployment')
      await prisma.deployment.create({
        data: {
          id: deploymentId,
          tenantId,
          releaseId,
          environment: 'production',
          edition: 'cloud',
          provider: 'netlify',
          status: 'succeeded',
          url: 'https://app.example.com',
          startedAt: BigInt(sinceTs + 38),
          finishedAt: BigInt(sinceTs + 40),
          createdAt: BigInt(sinceTs + 38),
          updatedAt: BigInt(sinceTs + 40),
        },
      })

      const res = await getDraftContext(orgId, projectId, {}, 'project')
      expect(res.error).toBeNull()
      const ctx = res.data!
      expect(ctx.object).toBe('projects.update-draft-context')
      expect(ctx.subjectType).toBe('project')
      expect(ctx.subjectId).toBe(projectId)
      expect(ctx.lastUpdateId).toBe(initialUpdate.data!.id)
      expect(ctx.since).toBe(sinceTs)

      expect(ctx.statusChanges).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: statusEventId,
            recordId: issueId,
            recordType: 'issue',
            identifier: 'EVID-1',
            to: completedState.key,
            link: `/v1/organizations/${orgId}/issues/${issueId}`,
          }),
        ])
      )
      expect(ctx.dateMoves).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: dateEventId,
            recordId: issueId,
            recordType: 'issue',
            field: 'dueDate',
            link: `/v1/organizations/${orgId}/issues/${issueId}`,
          }),
          expect.objectContaining({
            id: projDateEventId,
            recordId: projectId,
            recordType: 'project',
            field: 'targetDate',
            link: `/v1/organizations/${orgId}/projects/${projectId}`,
          }),
        ])
      )
      expect(ctx.healthChanges).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: healthEventId,
            recordId: projectId,
            recordType: 'project',
            from: 'on-track',
            to: 'at-risk',
            link: `/v1/organizations/${orgId}/projects/${projectId}`,
          }),
        ])
      )
      expect(ctx.runs).toEqual([
        expect.objectContaining({
          id: runId,
          recordId: runId,
          projectId,
          issueId,
          number: 1,
          status: 'completed',
          provenance: 'untrusted-external',
          link: `/v1/organizations/${orgId}/runs/${runId}`,
        }),
      ])
      expect(ctx.verifications).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: checkId,
            recordId: checkId,
            kind: 'check',
            status: 'passed',
            link: `/v1/organizations/${orgId}/runs/${runId}/verifications/${checkId}`,
          }),
          expect.objectContaining({
            id: criterionId,
            recordId: criterionId,
            kind: 'acceptance-criterion',
            status: 'passed',
            link: `/v1/organizations/${orgId}/issues/${issueId}/acceptance-criteria/${criterionId}`,
          }),
        ])
      )
      expect(ctx.mergedPullRequests).toEqual([
        expect.objectContaining({
          id: prId,
          recordId: prId,
          repositoryId: repoId,
          number: 42,
          provenance: 'untrusted-external',
          url: 'https://github.com/876/projects/pull/42',
          link: 'https://github.com/876/projects/pull/42',
        }),
      ])
      expect(ctx.docsObligations).toEqual([
        expect.objectContaining({
          id: obligationId,
          recordId: obligationId,
          projectId,
          runId,
          status: 'fulfilled',
          link: `/v1/organizations/${orgId}/runs/${runId}`,
        }),
      ])
      expect(ctx.progressDelta).toMatchObject({
        recordId: projectId,
        link: `/v1/organizations/${orgId}/projects/${projectId}/progress`,
        workCompletedDelta: 1,
        workTotalDelta: 0,
        countRatioDelta: 1,
        percentageDelta: 100,
        runsCompletedDelta: 1,
        verificationVerifiedDelta: 2,
        documentationCurrentDelta: 1,
      })
      expect(ctx.releases).toEqual([
        expect.objectContaining({
          id: releaseId,
          recordId: releaseId,
          projectId,
          releaseUnitId: unitId,
          unit: 'evid-web',
          version: '1.2.0',
          status: 'released',
          headline: 'Evidence dashboard shipped',
          releasedAt: sinceTs + 35,
          link: `/v1/organizations/${orgId}/projects/${projectId}/releases/${releaseId}`,
        }),
      ])
      expect(ctx.productionDeployments).toEqual([
        expect.objectContaining({
          id: deploymentId,
          recordId: deploymentId,
          projectId,
          releaseId,
          releaseUnitId: unitId,
          unit: 'evid-web',
          version: '1.2.0',
          status: 'succeeded',
          headline: 'Evidence dashboard shipped',
          deployedAt: sinceTs + 40,
          link: `/v1/organizations/${orgId}/projects/${projectId}/releases/${releaseId}`,
        }),
      ])

      // Also verify Initiative equivalent aggregates attached project evidence
      const initiativeId = generateId('initiative')
      await prisma.initiative.create({
        data: {
          id: initiativeId,
          tenantId,
          name: 'Portfolio Initiative',
          slug: 'portfolio-initiative',
          createdAt: BigInt(baseNow - 1000),
          updatedAt: BigInt(baseNow - 1000),
        },
      })
      await prisma.initiativeProject.create({
        data: {
          id: generateId('initiativeProject'),
          tenantId,
          initiativeId,
          projectId,
          position: 0,
          createdAt: BigInt(baseNow - 500),
        },
      })

      const initRes = await getDraftContext(
        orgId,
        initiativeId,
        { since: sinceTs },
        'initiative'
      )
      expect(initRes.error).toBeNull()
      expect(initRes.data!.subjectType).toBe('initiative')
      expect(initRes.data!.subjectId).toBe(initiativeId)
      expect(initRes.data!.runs).toHaveLength(1)
      expect(initRes.data!.mergedPullRequests).toHaveLength(1)
      expect(initRes.data!.releases).toHaveLength(1)
      expect(initRes.data!.productionDeployments).toHaveLength(1)
      expect(initRes.data!.progressDelta.link).toBe(
        `/v1/organizations/${orgId}/initiatives/${initiativeId}/rollup`
      )
    })
  }
)
