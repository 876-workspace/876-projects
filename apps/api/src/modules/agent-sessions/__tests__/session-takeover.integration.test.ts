import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { start } from '../agent-session.service.js'

const now = () => BigInt(Math.floor(Date.now() / 1000))

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'an orchestrator taking over an idle one on the same Run',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const projectId = `prj_${suffix}`
    const issueId = `iss_${suffix}`
    const runId = `imprun_${suffix}`
    const earlierId = `agex_earlier_${suffix}`
    const workerId = `agex_worker_${suffix}`
    const userId = `user_${suffix}`

    beforeAll(async () => {
      const at = now()
      const stamp = { createdAt: at, updatedAt: at }
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, ...stamp },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'TAKE',
          slug: suffix,
          name: 'Takeover',
          ...stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'TAKE-1',
          title: 'Handed over work',
          ...stamp,
        },
      })
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          title: 'Run',
          targets: [],
          status: 'implementing',
          startedAt: at,
          ...stamp,
        },
      })
      for (const [id, parentExecutionId] of [
        [earlierId, null],
        [workerId, earlierId],
      ] as const)
        await prisma.execution.create({
          data: {
            id,
            tenantId,
            runId,
            parentExecutionId,
            delegationDepth: parentExecutionId ? 1 : 0,
            role: parentExecutionId ? 'implementer' : 'orchestrator',
            status: 'running',
            startedAt: at - 600n,
            lastServerActivityAt: at - 600n,
            ...stamp,
          },
        })
      for (const executionId of [earlierId, workerId])
        await prisma.issueClaim.create({
          data: {
            id: `iclm_${executionId}`,
            tenantId,
            projectId,
            issueId,
            runId,
            executionId,
            parentExecutionId: executionId === workerId ? earlierId : null,
            ownerUserId: userId,
            startedAt: at,
            lastHeartbeatAt: at,
            ...stamp,
          },
        })
    })

    afterAll(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('ends its record, moves the worker with its claim, and leaves the Run open', async () => {
      const started = await start(
        organizationId,
        {
          title: 'Carry on',
          issueKey: 'TAKE-1',
          identity: { role: 'orchestrator' },
        },
        userId
      )

      expect(started.error).toBeNull()
      const successorId = started.data!.session.id
      expect(started.data!.session.runId).toBe(runId)
      expect(started.data!.session.warnings).toMatchObject([
        { code: 'sessions-taken-over' },
      ])
      const rows = await prisma.execution.findMany({
        where: { tenantId, id: { in: [earlierId, workerId] } },
      })
      const byId = new Map(rows.map((row) => [row.id, row]))
      expect(byId.get(earlierId)).toMatchObject({ status: 'interrupted' })
      expect(byId.get(workerId)).toMatchObject({
        status: 'running',
        finishedAt: null,
        parentExecutionId: successorId,
      })
      expect(
        await prisma.issueClaim.findUniqueOrThrow({
          where: { id: `iclm_${workerId}` },
        })
      ).toMatchObject({ releasedAt: null, parentExecutionId: successorId })
      expect(
        (await prisma.run.findUniqueOrThrow({ where: { id: runId } })).status
      ).toBe('implementing')
      expect(
        await prisma.deliveryEvent.count({
          where: { tenantId, eventType: 'execution.interrupted' },
        })
      ).toBe(1)
    })

    it('takes over when an open session moves here without naming its role again', async () => {
      const at = now()
      const movingId = `agex_moving_${suffix}`
      const nativeRef = `claude-code:${suffix}`
      // The arrival above has since gone quiet.
      await prisma.execution.updateMany({
        where: { tenantId, runId, parentExecutionId: null, finishedAt: null },
        data: { startedAt: at - 600n, lastServerActivityAt: at - 600n },
      })
      await createIssueFixture({
        data: {
          id: `iss_other_${suffix}`,
          tenantId,
          projectId,
          number: 2,
          identifier: 'TAKE-2',
          title: 'Where it was',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.run.create({
        data: {
          id: `imprun_other_${suffix}`,
          tenantId,
          projectId,
          issueId: `iss_other_${suffix}`,
          number: 1,
          title: 'Run',
          targets: [],
          status: 'implementing',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.execution.create({
        data: {
          id: movingId,
          tenantId,
          runId: `imprun_other_${suffix}`,
          role: 'orchestrator',
          status: 'running',
          nativeRef,
          startedAt: at,
          lastServerActivityAt: at,
          createdAt: at,
          updatedAt: at,
        },
      })

      const moved = await start(
        organizationId,
        { title: 'Carry on again', issueKey: 'TAKE-1', nativeRef },
        userId
      )

      expect(moved.error).toBeNull()
      expect(moved.data!.session).toMatchObject({ id: movingId, runId })
      expect(moved.data!.session.warnings).toMatchObject([
        { code: 'sessions-taken-over' },
      ])
    })
  }
)
