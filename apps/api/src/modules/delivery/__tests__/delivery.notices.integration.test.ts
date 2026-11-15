import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../../../application.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { issueDelegationToken } from '../delivery.delegation-service.js'
import { updateDelegationRuntime } from '../delivery.runtime-service.js'
import { createExecutionReport } from '../delivery.report-service.js'
import { createAccessRequest } from '../delivery.access-service.js'
import { upsertRouteHealth } from '../delivery.route-health-service.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'execution notices database integration',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const projectId = `prj_${suffix}`
    const issueId = `iss_${suffix}`
    const runId = `imprun_${suffix}`
    const parentExecutionId = `agex_parent_${suffix}`
    const childExecutionId = `agex_child_${suffix}`
    const otherExecutionId = `agex_other_${suffix}`
    const briefId = `impbrf_${suffix}`

    const app = createApp()
    const base = `/v1/organizations/${organizationId}/delivery`
    let parentToken: string
    let otherToken: string
    const at = BigInt(Math.floor(Date.now() / 1000))

    beforeAll(async () => {
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'NOTIF',
          slug: suffix,
          name: 'Notices project',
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
          identifier: 'NOTIF-1',
          title: 'Notices test issue',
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
          title: 'Notices run',
          targets: [],
          status: 'implementing',
          executionPattern: 'direct',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.brief.create({
        data: {
          id: briefId,
          tenantId,
          runId,
          key: 'P2',
          title: 'Implementation Brief',
          bodyMarkdown: 'Test brief',
          status: 'ready',
          scopePaths: [],
          forbiddenPaths: [],
          position: 1,
          createdAt: at,
          updatedAt: at,
        },
      })

      // Parent execution (orchestrator)
      await prisma.execution.create({
        data: {
          id: parentExecutionId,
          tenantId,
          runId,
          role: 'orchestrator',
          harnessKey: 'claude',
          modelKey: 'claude-3-7-sonnet',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })

      // Other execution (unrelated worker)
      await prisma.execution.create({
        data: {
          id: otherExecutionId,
          tenantId,
          runId,
          role: 'worker',
          harnessKey: 'codex',
          modelKey: 'gpt-4o',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })

      // Child task
      await prisma.runTask.create({
        data: {
          id: 'itask_child_1',
          tenantId,
          projectId,
          issueId,
          title: 'Child task',
          status: 'pending',
          createdAt: at,
          updatedAt: at,
        },
      })

      // Child execution
      await prisma.execution.create({
        data: {
          id: childExecutionId,
          tenantId,
          runId,
          parentExecutionId,
          briefId,
          taskId: 'itask_child_1',
          role: 'worker',
          harnessKey: 'agy',
          modelKey: 'claude-3-5-sonnet',
          status: 'running',
          startedAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })

      await prisma.executionRuntimeBinding.create({
        data: {
          tenantId,
          executionId: childExecutionId,
          provider: 'local',
          authority: 'observed',
          harness: 'agy',
          model: 'claude-3-5-sonnet',
          runtimeStatus: 'starting',
          runtimeUpdatedAt: at,
          heartbeatAt: at,
        },
      })

      const parentIssue = await issueDelegationToken(
        organizationId,
        parentExecutionId,
        {}
      )
      if (parentIssue.error) throw new Error(parentIssue.error.message)
      parentToken = parentIssue.data.token

      const otherIssue = await issueDelegationToken(
        organizationId,
        otherExecutionId,
        {}
      )
      if (otherIssue.error) throw new Error(otherIssue.error.message)
      otherToken = otherIssue.data.token
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('produces child.connected notice on runtime-update to connected and deduplicates', async () => {
      const res1 = await updateDelegationRuntime(
        organizationId,
        childExecutionId,
        {
          runtimeStatus: 'connected',
        }
      )
      expect(res1.error).toBeNull()

      // Verify notice in database
      const notices1 = await prisma.executionNotice.findMany({
        where: {
          tenantId,
          recipientExecutionId: parentExecutionId,
          kind: 'child.connected',
        },
      })
      expect(notices1).toHaveLength(1)
      expect(notices1[0].dedupeKey).toBe(`connected:${childExecutionId}`)
      expect(notices1[0].summary).toBe(
        'agy/claude-3-5-sonnet worker on Brief P2 (itask_child_1): connected and working.'
      )

      // Call again to verify deduplication
      const res2 = await updateDelegationRuntime(
        organizationId,
        childExecutionId,
        {
          runtimeStatus: 'connected',
        }
      )
      expect(res2.error).toBeNull()

      const notices2 = await prisma.executionNotice.findMany({
        where: {
          tenantId,
          recipientExecutionId: parentExecutionId,
          kind: 'child.connected',
        },
      })
      expect(notices2).toHaveLength(1) // Still exactly 1
    })

    it('produces scope.violation notice when scopeViolations are reported and deduplicates', async () => {
      const res = await updateDelegationRuntime(
        organizationId,
        childExecutionId,
        {
          scopeViolations: ['src/out-of-scope.ts', 'src/forbidden.ts'],
        }
      )
      expect(res.error).toBeNull()

      const notices = await prisma.executionNotice.findMany({
        where: {
          tenantId,
          recipientExecutionId: parentExecutionId,
          kind: 'scope.violation',
        },
      })
      expect(notices).toHaveLength(1)
      expect(notices[0].dedupeKey).toBe(`scope:${childExecutionId}`)
      expect(notices[0].summary).toContain(
        'changed files outside its scope: src/out-of-scope.ts, src/forbidden.ts'
      )
    })

    it('produces child.unconfirmed notice on startupUnconfirmed metadata', async () => {
      const res = await updateDelegationRuntime(
        organizationId,
        childExecutionId,
        {
          metadata: { startupUnconfirmed: true },
        }
      )
      expect(res.error).toBeNull()

      const notices = await prisma.executionNotice.findMany({
        where: {
          tenantId,
          recipientExecutionId: parentExecutionId,
          kind: 'child.unconfirmed',
        },
      })
      expect(notices).toHaveLength(1)
      expect(notices[0].dedupeKey).toBe(`unconfirmed:${childExecutionId}`)
      expect(notices[0].summary).toContain(
        'has not connected to 876 after 4 min'
      )
    })

    it('produces child.question notice on createAccessRequest', async () => {
      const res = await createAccessRequest(
        organizationId,
        childExecutionId,
        'dummy_token',
        {
          issueId,
          capability: 'issue.comment.write',
          reason: 'Need permission to write updates',
        }
      )
      expect(res.error).toBeNull()

      const notices = await prisma.executionNotice.findMany({
        where: {
          tenantId,
          recipientExecutionId: parentExecutionId,
          kind: 'child.question',
        },
      })
      expect(notices).toHaveLength(1)
      expect(notices[0].dedupeKey).toBe(`question:${res.data!.id}`)
      expect(notices[0].summary).toContain(
        `requests issue.comment.write on ${issueId}`
      )
    })

    it('produces child.report notice on createExecutionReport', async () => {
      const reportRes = await createExecutionReport(
        organizationId,
        childExecutionId,
        {
          status: 'partial',
          summary: 'Completed 50% of the tasks',
          bodyMarkdown: 'Detailed progress report',
        }
      )
      expect(reportRes.error).toBeNull()

      const notices = await prisma.executionNotice.findMany({
        where: {
          tenantId,
          recipientExecutionId: parentExecutionId,
          kind: 'child.report',
        },
      })
      expect(notices).toHaveLength(1)
      expect(notices[0].dedupeKey).toBe(`report:${reportRes.data!.id}`)
      expect(notices[0].summary).toContain(
        `filed a partial report ${reportRes.data!.id}: Completed 50% of the tasks`
      )
    })

    it('produces route.suspended and route.restored notices on route status transitions', async () => {
      // 1. Suspend route
      const resetAtSec = Math.floor(Date.now() / 1000) + 3600
      const suspRes = await upsertRouteHealth(organizationId, {
        harnessKey: 'claude',
        accountRef: '*',
        model: 'claude-3-7-sonnet',
        status: 'suspended',
        reason: 'quota',
        resetAt: resetAtSec,
      })
      expect(suspRes.error).toBeNull()

      // Parent execution should receive notice because it has a child created in the last 24h
      const suspNotices = await prisma.executionNotice.findMany({
        where: {
          tenantId,
          recipientExecutionId: parentExecutionId,
          kind: 'route.suspended',
        },
      })
      expect(suspNotices).toHaveLength(1)
      expect(suspNotices[0].summary).toContain('suspended until')

      // Other execution has no children, so it should not receive a route notice
      const otherNotices = await prisma.executionNotice.findMany({
        where: {
          tenantId,
          recipientExecutionId: otherExecutionId,
          kind: 'route.suspended',
        },
      })
      expect(otherNotices).toHaveLength(0)

      // 2. Restore route to healthy
      const restRes = await upsertRouteHealth(organizationId, {
        harnessKey: 'claude',
        accountRef: '*',
        model: 'claude-3-7-sonnet',
        status: 'healthy',
      })
      expect(restRes.error).toBeNull()

      const restNotices = await prisma.executionNotice.findMany({
        where: {
          tenantId,
          recipientExecutionId: parentExecutionId,
          kind: 'route.restored',
        },
      })
      expect(restNotices).toHaveLength(1)
      expect(restNotices[0].summary).toBe(
        'route claude|*|claude-3-7-sonnet: available again.'
      )
    })

    it('produces child.exited notice on terminal runtime status and deduplicates', async () => {
      const res = await updateDelegationRuntime(
        organizationId,
        childExecutionId,
        {
          runtimeStatus: 'exited',
          endReason: 'completed',
        }
      )
      expect(res.error).toBeNull()

      const notices = await prisma.executionNotice.findMany({
        where: {
          tenantId,
          recipientExecutionId: parentExecutionId,
          kind: 'child.exited',
        },
      })
      expect(notices).toHaveLength(1)
      expect(notices[0].dedupeKey).toBe(`terminal:${childExecutionId}`)
    })

    it('GET /delivery/executions/:id/notices and POST /delivery/executions/:id/notices/seen work for the execution credential and enforce auth', async () => {
      // Parent reads its unseen notices
      const getRes = await request(app)
        .get(
          `${base}/executions/${parentExecutionId}/notices?unseen=1&limit=20`
        )
        .set('authorization', `Bearer ${parentToken}`)

      expect(getRes.status).toBe(200)
      expect(getRes.body.data.object).toBe('list')
      const unseenList = getRes.body.data.data
      expect(unseenList.length).toBeGreaterThan(0)

      // All returned notices should have seenAt: null
      for (const n of unseenList) {
        expect(n.seenAt).toBeNull()
      }

      // Other execution token cannot read parent execution notices
      const forbiddenGet = await request(app)
        .get(
          `${base}/executions/${parentExecutionId}/notices?unseen=1&limit=20`
        )
        .set('authorization', `Bearer ${otherToken}`)

      expect(forbiddenGet.status).toBe(403)

      // Mark first notice seen
      const firstNoticeId = unseenList[0].id
      const seenRes = await request(app)
        .post(`${base}/executions/${parentExecutionId}/notices/seen`)
        .set('authorization', `Bearer ${parentToken}`)
        .send({ ids: [firstNoticeId] })

      expect(seenRes.status).toBe(200)
      expect(seenRes.body.data).toEqual({
        seen: [firstNoticeId],
        count: 1,
      })

      // Other execution token cannot mark seen on parent notices
      const forbiddenSeen = await request(app)
        .post(`${base}/executions/${parentExecutionId}/notices/seen`)
        .set('authorization', `Bearer ${otherToken}`)
        .send({ ids: [firstNoticeId] })

      expect(forbiddenSeen.status).toBe(403)

      // Re-fetch unseen notices - the marked notice should no longer be in unseen list
      const afterRes = await request(app)
        .get(
          `${base}/executions/${parentExecutionId}/notices?unseen=1&limit=20`
        )
        .set('authorization', `Bearer ${parentToken}`)

      expect(afterRes.status).toBe(200)
      const afterIds = afterRes.body.data.data.map((n: { id: string }) => n.id)
      expect(afterIds).not.toContain(firstNoticeId)
      expect(afterIds.length).toBe(unseenList.length - 1)
    })
  }
)
