import { createIssueFixture } from '../../../test/issue-fixture.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { LIVE_EXECUTION_TTL_SECONDS } from '@876/projects/contracts'
import { claimPresence, renewPresence } from '../harness-session.repository.js'

const tenantId = 'presence_sql_test_tenant'
const sessionId = 'presence_sql_test_session'
const stamp = 1700000000n

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'presence lease database semantics',
  () => {
    beforeAll(async () => {
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: 'presence_sql_test_org',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: 'presence_project',
          tenantId,
          key: 'PRES',
          slug: 'presence',
          name: 'Presence',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: 'presence_issue',
          tenantId,
          projectId: 'presence_project',
          number: 1,
          identifier: 'PRES-1',
          title: 'Presence',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.run.create({
        data: {
          id: 'presence_run',
          tenantId,
          projectId: 'presence_project',
          issueId: 'presence_issue',
          number: 1,
          title: 'Presence',
          targets: [],
          status: 'implementing',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    })

    beforeEach(async () => {
      await prisma.execution.deleteMany({ where: { tenantId } })
      await prisma.harnessSession.deleteMany({ where: { tenantId } })
      await prisma.harnessSession.create({
        data: {
          id: sessionId,
          tenantId,
          status: 'active',
          startedAt: stamp,
          lastSeenAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      for (const id of ['worker-1', 'worker-2', 'worker-3'])
        await prisma.execution.create({
          data: {
            id,
            tenantId,
            runId: 'presence_run',
            role: 'implementer',
            status: 'running',
            harnessSessionId: sessionId,
            createdAt: stamp,
            updatedAt: stamp,
          },
        })
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('claims and renews a lease with typed Unix-second arithmetic', async () => {
      expect(
        await claimPresence(tenantId, sessionId, 'worker-1', 'hash-1', stamp)
      ).toBe(1)
      expect(
        await claimPresence(
          tenantId,
          sessionId,
          'worker-2',
          'hash-2',
          stamp + 1n
        )
      ).toBe(0)
      expect(
        await renewPresence(tenantId, sessionId, 'wrong-hash', stamp + 25n)
      ).toBe(0)
      expect(
        await renewPresence(tenantId, sessionId, 'hash-1', stamp + 25n)
      ).toBe(1)

      const session = await prisma.harnessSession.findUniqueOrThrow({
        where: { id: sessionId },
      })
      expect(session.lastSeenAt).toBe(stamp + 25n)
      expect(session.metadata).toMatchObject({
        presenceMode: 'process-lease',
        leaseExecutionId: 'worker-1',
        leaseTokenHash: 'hash-1',
        leaseObservedAt: Number(stamp + 25n),
      })
    })

    it('allows expired takeover without crossing tenant or active-state boundaries', async () => {
      expect(
        await claimPresence(
          'other-tenant',
          sessionId,
          'worker-1',
          'hash-1',
          stamp
        )
      ).toBe(0)
      expect(
        await claimPresence(tenantId, sessionId, 'worker-1', 'hash-1', stamp)
      ).toBe(1)
      const expired = stamp + BigInt(LIVE_EXECUTION_TTL_SECONDS) + 1n
      expect(
        await claimPresence(tenantId, sessionId, 'worker-2', 'hash-2', expired)
      ).toBe(1)
      expect(
        await renewPresence(tenantId, sessionId, 'hash-1', expired + 25n)
      ).toBe(0)
      await prisma.harnessSession.update({
        where: { id: sessionId },
        data: { status: 'completed' },
      })
      expect(
        await claimPresence(
          tenantId,
          sessionId,
          'worker-3',
          'hash-3',
          expired * 2n
        )
      ).toBe(0)
    })
  }
)
