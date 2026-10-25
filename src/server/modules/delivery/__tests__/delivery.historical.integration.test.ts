import { createIssueFixture } from '../../../test/issue-fixture.js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../../../application.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import { HISTORICAL_RUN_CUTOFF } from '../delivery.historical.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'audited historical reconciliation',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`,
      organizationId = `org_${suffix}`,
      projectId = `prj_${suffix}`,
      issueId = `iss_${suffix}`,
      runId = `imprun_${suffix}`
    const app = createApp()
    const endpoint = `/v1/organizations/${organizationId}/delivery/runs/${runId}/reconcile-historical`
    const body = {
      reconciliationBasis: 'legacy-import',
      sourceEvidence: ['https://github.com/876-workspace/876/pull/832'],
      missingEvidence: ['plan', 'report'],
      summary:
        'Historical partial attempt; original planning and report evidence were never recorded.',
    }
    beforeAll(async () => {
      const now = BigInt(Math.floor(Date.now() / 1000))
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: now, updatedAt: now },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'HIST',
          slug: suffix,
          name: 'History',
          createdAt: now,
          updatedAt: now,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'HIST-1',
          title: 'Legacy',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          title: 'Legacy attempt',
          targets: [],
          status: 'blocked',
          createdAt: now,
          updatedAt: now,
        },
      })
    })
    afterAll(async () => {
      await prisma.historicalRunReconciliation.deleteMany({
        where: { tenantId },
      })
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })
    it('rejects unauthenticated requests and fresh Runs', async () => {
      expect((await request(app).post(endpoint).send(body)).status).toBe(401)
      expect(
        (
          await request(app)
            .post(endpoint)
            .set('x-876-service-token', 'scoped-test-token')
            .send(body)
        ).status
      ).toBe(409)
      expect(
        await prisma.historicalRunReconciliation.count({ where: { runId } })
      ).toBe(0)
    })
    it('records an explicit partial result and named trusted actor without inventing evidence', async () => {
      await prisma.run.update({
        where: { id: runId },
        data: { createdAt: BigInt(HISTORICAL_RUN_CUTOFF - 1) },
      })
      const result = await request(app)
        .post(endpoint)
        .set('x-876-service-token', 'scoped-test-token')
        .send(body)
      expect(result.status).toBe(200)
      expect(result.body.data).toMatchObject({
        status: 'completed',
        result: 'partial',
        planRevisionId: null,
      })
      const audit = await prisma.historicalRunReconciliation.findUniqueOrThrow({
        where: { runId },
      })
      expect(audit.actorId).toBeTruthy()
      expect(audit.sourceEvidence).toEqual(body.sourceEvidence)
      expect(audit.missingEvidence).toEqual(body.missingEvidence)
      expect(audit.originalStatus).toBe('blocked')
      expect(await prisma.execution.count({ where: { runId } })).toBe(0)
    })
    it('cannot repeat reconciliation on the terminal Run', async () => {
      expect(
        (
          await request(app)
            .post(endpoint)
            .set('x-876-service-token', 'scoped-test-token')
            .send(body)
        ).status
      ).toBe(409)
      expect(
        await prisma.historicalRunReconciliation.count({ where: { runId } })
      ).toBe(1)
    })
  }
)
