import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { createApp } from '../../../application.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import { create as createPlan } from '../../plans/plans.service.js'
import {
  issueDelegationToken,
  revokeDelegationToken,
} from '../delivery.delegation-service.js'

vi.mock('../../../platform/team-identity.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../../platform/team-identity.js')
  >()),
  resolveTeamFlags: async () => new Set(),
  loadCoreTeamPeople: async () => [
    {
      membershipId: 'mem_launcher',
      userId: 'usr_launcher',
      organizationRole: 'staff',
      status: 'active',
      memberType: 'member',
      projectsAccess: true,
      permissions: ['projects.view', 'projects.edit'],
    },
  ],
}))

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'secret-less delegated bearer boundary',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`,
      organizationId = `org_${suffix}`,
      projectId = `prj_${suffix}`,
      issueId = `iss_${suffix}`,
      runId = `imprun_${suffix}`,
      executionId = `agex_${suffix}`
    const outsideProjectId = `prj_outside_${suffix}`
    const otherIssueId = `iss_other_${suffix}`
    const goalId = `ms_${suffix}`
    const outsideGoalId = `ms_outside_${suffix}`
    // A Run a person launched: an extra grant reaches as far as they can write.
    const launchedRunId = `imprun_launched_${suffix}`
    const launchedExecutionId = `agex_launched_${suffix}`
    const decisionId = `dec_${suffix}`
    const parentExecutionId = `agex_parent_${suffix}`
    let planId: string
    let parentToken: string
    const app = createApp()
    const base = `/v1/organizations/${organizationId}`
    let token: string, tokenId: string
    beforeAll(async () => {
      const at = BigInt(Math.floor(Date.now() / 1000))
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'AUTH',
          slug: suffix,
          name: 'Worker auth',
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
          identifier: 'AUTH-1',
          title: 'Scoped auth',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          title: 'Auth run',
          targets: [],
          status: 'implementing',
          executionPattern: 'direct',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.execution.create({
        data: {
          id: parentExecutionId,
          tenantId,
          runId,
          role: 'orchestrator',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.execution.create({
        data: {
          id: executionId,
          tenantId,
          runId,
          role: 'implementer',
          parentExecutionId,
          harnessKey: 'codex',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.run.create({
        data: {
          id: launchedRunId,
          tenantId,
          projectId,
          issueId,
          number: 2,
          title: 'Launched run',
          targets: [],
          status: 'implementing',
          executionPattern: 'direct',
          createdByUserId: 'usr_launcher',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.execution.create({
        data: {
          id: launchedExecutionId,
          tenantId,
          runId: launchedRunId,
          role: 'implementer',
          personUserId: 'usr_launcher',
          harnessKey: 'codex',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })
      const issued = await issueDelegationToken(organizationId, executionId, {})
      if (issued.error) throw new Error(issued.error.message)
      token = issued.data.token
      tokenId = issued.data.id
      const parent = await issueDelegationToken(
        organizationId,
        parentExecutionId,
        {}
      )
      if (parent.error) throw new Error(parent.error.message)
      parentToken = parent.data.token
      await prisma.project.create({
        data: {
          id: outsideProjectId,
          tenantId,
          key: 'OUT',
          slug: `out-${suffix}`,
          name: 'Outside project',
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
          identifier: 'AUTH-2',
          title: 'Independent needle issue',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.goal.createMany({
        data: [
          {
            id: goalId,
            tenantId,
            projectId,
            key: 'needle-goal',
            name: 'Needle goal',
            createdAt: at,
            updatedAt: at,
          },
          {
            id: outsideGoalId,
            tenantId,
            projectId: outsideProjectId,
            key: 'outside',
            name: 'Outside goal',
            createdAt: at,
            updatedAt: at,
          },
        ],
      })
      const plan = await createPlan(organizationId, projectId, {
        title: 'Needle plan',
        body: 'Plan details',
        kind: 'exploration',
      })
      if (plan.error) throw new Error(plan.error.message)
      planId = plan.data.id
      await prisma.decision.create({
        data: {
          id: decisionId,
          tenantId,
          projectId,
          runId,
          number: 1,
          title: 'Needle decision',
          status: 'proposed',
          bodyMarkdown: 'Decision details',
          createdAt: at,
          updatedAt: at,
        },
      })
    })
    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })
    it.each(['issues', 'goals', 'plans', 'decisions'] as const)(
      'searches %s within the credential project',
      async (resource) => {
        const [path, id] = {
          issues: ['/issues?q=needle', otherIssueId],
          goals: [`/goals?projectId=${projectId}&q=needle`, goalId],
          plans: [`/projects/${projectId}/plans?q=needle`, planId],
          decisions: [
            `/delivery/projects/${projectId}/decisions?q=needle`,
            decisionId,
          ],
        }[resource]
        const result = await request(app)
          .get(base + path)
          .set('authorization', `Bearer ${token}`)
        expect(result.status).toBe(200)
        expect(
          result.body.data.data.map(
            (row: { id?: string; decision?: { id: string } }) =>
              row.id ?? row.decision?.id
          )
        ).toEqual([id])
      }
    )
    it.each(['issues', 'goals', 'plans', 'decisions'] as const)(
      'gets an independent %s record within the credential project',
      async (resource) => {
        const [path, id] = {
          issues: [`/issues/${otherIssueId}`, otherIssueId],
          goals: [`/goals/${goalId}`, goalId],
          plans: [`/projects/${projectId}/plans/${planId}`, planId],
          decisions: [`/delivery/decisions/${decisionId}`, decisionId],
        }[resource]
        const result = await request(app)
          .get(base + path)
          .set('authorization', `Bearer ${token}`)
        expect(result.status).toBe(200)
        expect(result.body.data.id).toBe(id)
      }
    )
    it.each(['issues', 'goals', 'plans', 'decisions'] as const)(
      'rejects a %s list for another project',
      async (resource) => {
        const path = {
          issues: `/issues?project=${outsideProjectId}`,
          goals: `/goals?projectId=${outsideProjectId}`,
          plans: `/projects/${outsideProjectId}/plans`,
          decisions: `/delivery/projects/${outsideProjectId}/decisions`,
        }[resource]
        const result = await request(app)
          .get(base + path)
          .set('authorization', `Bearer ${token}`)
        expect(result.status).toBe(403)
      }
    )
    it('rejects direct Goal access in another project', async () => {
      const result = await request(app)
        .get(`${base}/goals/${outsideGoalId}`)
        .set('authorization', `Bearer ${token}`)
      expect(result.status).toBe(404)
    })
    it.each(['issue', 'goal'] as const)(
      'renames a project %s with additional authority',
      async (resource) => {
        const issued = await issueDelegationToken(
          organizationId,
          launchedExecutionId,
          { additionalCapabilities: ['issue.update', 'goal.manage'] }
        )
        if (issued.error) throw new Error(issued.error.message)
        const [path, field] =
          resource === 'issue'
            ? [`/issues/${otherIssueId}`, 'title']
            : [`/goals/${goalId}`, 'name']
        const result = await request(app)
          .patch(base + path)
          .set('authorization', `Bearer ${issued.data.token}`)
          .send({ [field]: 'Updated needle record' })
        expect(result.status).toBe(200)
        expect(result.body.data[field]).toBe('Updated needle record')
      }
    )
    it('adds approved capability access to a token that used role defaults', async () => {
      const created = await request(app)
        .post(`${base}/delivery/executions/${executionId}/access-requests`)
        .set('authorization', `Bearer ${token}`)
        .send({
          issueId: otherIssueId,
          capability: 'goal.manage',
          reason: 'Rename the goal',
        })
      expect(created.status).toBe(201)

      const result = await request(app)
        .post(
          `${base}/delivery/access-requests/${created.body.data.id}/decision`
        )
        .set('authorization', `Bearer ${parentToken}`)
        .send({ parentExecutionId, approve: true })
      expect(result.status).toBe(200)
      expect(result.body.data.status).toBe('approved')

      const changed = await request(app)
        .patch(`${base}/goals/${goalId}`)
        .set('authorization', `Bearer ${token}`)
        .send({ name: 'Approved goal rename' })
      expect(changed.status).toBe(200)
      expect(changed.body.data.name).toBe('Approved goal rename')
    })
    it('verifies the real token without a service credential and reads assigned execution', async () => {
      const verified = await request(app)
        .post(`${base}/delivery/delegation-tokens/verify`)
        .set('authorization', `Bearer ${token}`)
        .send({ token })
      expect(verified.status).toBe(200)
      expect(verified.body.data.executionId).toBe(executionId)
      const own = await request(app)
        .get(`${base}/delivery/executions/${executionId}`)
        .set('authorization', `Bearer ${token}`)
      expect(own.status).toBe(200)
      expect(own.body.data.id).toBe(executionId)
    })
    it('allows own execution updates and denies another execution, tenant, or operator operation', async () => {
      expect(
        (
          await request(app)
            .patch(`${base}/delivery/executions/${executionId}`)
            .set('authorization', `Bearer ${token}`)
            .send({ rawModelIdentifier: 'worker-test' })
        ).status
      ).toBe(200)
      expect(
        (
          await request(app)
            .patch(`${base}/delivery/executions/agex_other`)
            .set('authorization', `Bearer ${token}`)
            .send({ status: 'completed' })
        ).status
      ).toBe(403)
      expect(
        (
          await request(app)
            .get(
              `/v1/organizations/org_other/delivery/executions/${executionId}`
            )
            .set('authorization', `Bearer ${token}`)
        ).status
      ).toBe(403)
      expect(
        (
          await request(app)
            .get(`${base}/guidance-admin`)
            .set('authorization', `Bearer ${token}`)
        ).status
      ).toBe(403)
      expect(
        (
          await request(app)
            .patch(`${base}/delivery/runs/${runId}`)
            .set('authorization', `Bearer ${token}`)
            .send({ status: 'verifying' })
        ).status
      ).toBe(403)
    })
    it('does not permit session borrowing or token probing', async () => {
      expect(
        (
          await request(app)
            .patch(`${base}/delivery/executions/${executionId}`)
            .set('authorization', `Bearer ${token}`)
            .send({ harnessSessionId: 'hses_unrelated' })
        ).status
      ).toBe(403)
      expect(
        (
          await request(app)
            .post(`${base}/delivery/delegation-tokens/verify`)
            .set('authorization', `Bearer ${token}`)
            .send({ token: 'pjdt_other' })
        ).status
      ).toBe(403)
    })
    it('binds its own native session and reads assigned project and issue through the mixed auth boundary', async () => {
      const session = await request(app)
        .post(`${base}/delivery/harness-sessions`)
        .set('authorization', `Bearer ${token}`)
        .send({
          projectId,
          harnessKey: 'codex',
          externalSessionId: `native-${suffix}`,
          sourceRef: `delegated:${executionId}`,
        })
      expect(session.status).toBe(201)
      expect(
        (
          await request(app)
            .patch(`${base}/delivery/executions/${executionId}`)
            .set('authorization', `Bearer ${token}`)
            .send({ harnessSessionId: session.body.data.id })
        ).status
      ).toBe(200)
      expect(
        (
          await request(app)
            .get(`${base}/projects/${projectId}`)
            .set('authorization', `Bearer ${token}`)
        ).status
      ).toBe(200)
      expect(
        (
          await request(app)
            .get(`${base}/issues/${issueId}`)
            .set('authorization', `Bearer ${token}`)
        ).status
      ).toBe(200)
    })
    it('records authenticated link writes as activity without minting a lease', async () => {
      const execution = await prisma.execution.findUniqueOrThrow({
        where: { id: executionId },
      })
      const session = await prisma.harnessSession.findUniqueOrThrow({
        where: { id: execution.harnessSessionId! },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: { updatedAt: 1n, lastServerActivityAt: null },
      })
      expect(
        (
          await request(app)
            .get(`${base}/issues/${issueId}`)
            .set('authorization', `Bearer ${token}`)
        ).status
      ).toBe(200)
      expect(
        (
          await request(app)
            .post(`${base}/issues/${issueId}/development-links`)
            .set('authorization', `Bearer ${token}`)
            .send({ kind: 'invalid', executionId, runId })
        ).status
      ).toBe(400)
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).updatedAt
      ).toBe(1n)
      const result = await request(app)
        .post(`${base}/issues/${issueId}/development-links`)
        .set('authorization', `Bearer ${token}`)
        .send({
          kind: 'pull-request',
          url: 'https://github.com/example/repo/pull/1',
          executionId,
          runId,
        })
      expect(result.status).toBe(201)
      await vi.waitFor(async () => {
        expect(
          (
            await prisma.execution.findUniqueOrThrow({
              where: { id: executionId },
            })
          ).lastServerActivityAt
        ).toBeGreaterThan(1n)
      })
      expect(
        (
          await prisma.harnessSession.findUniqueOrThrow({
            where: { id: session.id },
          })
        ).metadata
      ).toEqual(session.metadata)
      expect(
        (
          await prisma.execution.findUniqueOrThrow({
            where: { id: executionId },
          })
        ).updatedAt
      ).toBe(1n)
    })
    it('rejects revoked tokens on the next request', async () => {
      await revokeDelegationToken(organizationId, tokenId)
      expect(
        (
          await request(app)
            .get(`${base}/delivery/executions/${executionId}`)
            .set('authorization', `Bearer ${token}`)
        ).status
      ).toBe(403)
    })
  }
)
