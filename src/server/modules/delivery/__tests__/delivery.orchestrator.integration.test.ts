import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../../../application.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'orchestrator planning flow on the isolated database',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const projectId = `prj_${suffix}`
    const issueId = `iss_${suffix}`
    const otherIssueId = `iss_other_${suffix}`
    const app = createApp()
    const base = `/v1/organizations/${organizationId}`
    const auth = { 'X-876-Service-Token': 'scoped-test-token' }
    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })
    it('persists a linked Plan revision, Run phases, scoped Brief and retry context without changing product acceptance', async () => {
      const at = BigInt(Math.floor(Date.now() / 1000))
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'ORCH',
          slug: suffix,
          name: 'Orchestrator planning',
          createdAt: at,
          updatedAt: at,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'ORCH-1',
          title: 'Publish verified results',
          description: 'Users can inspect verified results.',
          createdAt: at,
          updatedAt: at,
        },
      })
      await createIssueFixture({
        data: {
          id: otherIssueId,
          tenantId,
          projectId,
          number: 2,
          identifier: 'ORCH-2',
          title: 'Prepare results',
          createdAt: at,
          updatedAt: at,
        },
      })
      const started = await request(app)
        .post(`${base}/delivery/agent-sessions`)
        .set(auth)
        .send({
          title: 'Coordinate results',
          projectId,
          issueKey: 'ORCH-1',
          identity: { role: 'orchestrator' },
        })
      expect(started.status, JSON.stringify(started.body)).toBe(201)
      const { id: executionId, runId } = started.body.data.session
      const created = await request(app)
        .post(`${base}/projects/${projectId}/plans`)
        .set(auth)
        .send({
          title: 'Results delivery',
          kind: 'project',
          body: 'Research constraints, implement, then verify.',
          authorExecutionId: executionId,
          associations: [
            { targetType: 'issue', targetId: otherIssueId, relation: 'plans' },
            { targetType: 'issue', targetId: issueId, relation: 'plans' },
          ],
        })
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      const plan = created.body.data
      const adopted = await request(app)
        .patch(`${base}/delivery/runs/${runId}`)
        .set(auth)
        .send({
          planId: plan.id,
          planRevisionId: plan.page.currentRevisionId,
          expectedCurrentRevisionId: null,
          planAdoptionReason: 'Initial delivery plan',
        })
      expect(adopted.status, JSON.stringify(adopted.body)).toBe(200)
      expect(adopted.body.data).toMatchObject({
        planId: plan.id,
        planRevisionId: plan.page.currentRevisionId,
      })
      const unrelatedIssueId = `iss_unrelated_${suffix}`
      await createIssueFixture({
        data: {
          id: unrelatedIssueId,
          tenantId,
          projectId,
          number: 3,
          identifier: 'ORCH-3',
          title: 'Unrelated acceptance',
          createdAt: at,
          updatedAt: at,
        },
      })
      const unrelatedRun = await request(app)
        .post(`${base}/delivery/issues/ORCH-3/runs`)
        .set(auth)
        .send({ title: 'Unrelated delivery', executionPattern: 'direct' })
      expect(unrelatedRun.status, JSON.stringify(unrelatedRun.body)).toBe(201)
      const deniedPin = await request(app)
        .patch(`${base}/delivery/runs/${unrelatedRun.body.data.id}`)
        .set(auth)
        .send({
          planId: plan.id,
          planRevisionId: plan.page.currentRevisionId,
          expectedCurrentRevisionId: null,
          planAdoptionReason: 'Unrelated plan',
        })
      expect(deniedPin.status).toBe(400)
      expect(deniedPin.body.data).toBeNull()
      expect(deniedPin.body.error.code).toBe('projects/invalid-request')
      const phase = await request(app)
        .post(`${base}/delivery/runs/${runId}/steps`)
        .set(auth)
        .send({
          key: 'validate-results',
          title: 'Validate results',
          objectiveMarkdown: 'Prove published results are verified.',
          completionCriteria: ['Local verification passes'],
          executionId,
        })
      expect(phase.status, JSON.stringify(phase.body)).toBe(201)
      const brief = await request(app)
        .post(`${base}/delivery/runs/${runId}/briefs`)
        .set(auth)
        .send({
          key: 'implement-results',
          title: 'Implement results',
          stepId: phase.body.data.id,
          bodyMarkdown: 'Implement results. Verify with the local API tests.',
          scopePaths: ['src/server/modules/results'],
          forbiddenPaths: ['src/server/providers'],
          executionId,
        })
      expect(brief.status, JSON.stringify(brief.body)).toBe(201)
      const retry = await request(app)
        .post(`${base}/delivery/runs/${runId}/briefs`)
        .set(auth)
        .send({
          key: 'retry-results',
          title: 'Retry results',
          stepId: phase.body.data.id,
          bodyMarkdown: 'Continue with the missing verification.',
          predecessorBriefId: brief.body.data.id,
          lineageKind: 'continuation',
          continuationReason: 'Complete verification evidence',
          scopePaths: ['src/server/modules/results'],
          forbiddenPaths: ['src/server/providers'],
          executionId,
        })
      expect(retry.status, JSON.stringify(retry.body)).toBe(201)
      const context = await request(app)
        .get(`${base}/delivery/briefs/${retry.body.data.id}/context`)
        .set(auth)
      expect(context.status, JSON.stringify(context.body)).toBe(200)
      expect(context.body.data.issue).toMatchObject({
        id: issueId,
        description: 'Users can inspect verified results.',
      })
      expect(context.body.data.brief).toMatchObject({
        predecessorBriefId: brief.body.data.id,
        continuationReason: 'Complete verification evidence',
        scopePaths: ['src/server/modules/results'],
        forbiddenPaths: ['src/server/providers'],
      })
      const session = await request(app)
        .get(`${base}/delivery/agent-sessions/${executionId}`)
        .set(auth)
      expect(session.status).toBe(200)
      expect(session.body.data.runSteps).toEqual([
        expect.objectContaining({
          id: phase.body.data.id,
          title: 'Validate results',
          completionCriteria: ['Local verification passes'],
        }),
      ])
    })
  }
)
