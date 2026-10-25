import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { createApp } from '../../../application.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import {
  issueDelegationToken,
  revokeDelegationToken,
} from '../delivery.delegation-service.js'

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
          id: executionId,
          tenantId,
          runId,
          role: 'implementer',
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
    })
    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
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
            .send({ rawProfile: 'worker-test' })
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
      expect(
        (
          await request(app)
            .post(
              `${base}/delivery/harness-sessions/${session.body.data.id}/presence/start`
            )
            .set('authorization', `Bearer ${token}`)
            .send({ executionId })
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
