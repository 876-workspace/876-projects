import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { start, update } from '../agent-session.service.js'
import { listAgents } from '../live-record.service.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'a sub-agent that starts with its own Issue',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const userId = `user_${suffix}`
    const projectId = (key: string) => `prj_${key}_${suffix}`

    const startParent = async (input: { issueKey?: string } = {}) => {
      const parent = await start(
        organizationId,
        {
          title: 'Orchestrator',
          projectKey: 'OWN',
          identity: { role: 'orchestrator' },
          ...input,
        },
        userId
      )
      expect(parent.error).toBeNull()
      return parent.data!.session
    }
    const startChild = (
      sessionId: string,
      issueKey?: string,
      canWrite?: (project: string) => Promise<boolean>
    ) =>
      start(
        organizationId,
        {
          title: 'Sub-agent',
          tasks: [{ title: 'First step', status: 'in_progress' }],
          parent: { sessionId },
          ...(issueKey ? { issueKey } : {}),
        },
        userId,
        canWrite
      )
    const openClaims = async (executionId: string) =>
      (
        await prisma.issueClaim.findMany({
          where: { tenantId, executionId, releasedAt: null },
          select: { issueId: true, projectId: true },
        })
      ).map((claim) => [claim.issueId, claim.projectId])

    beforeAll(async () => {
      const at = BigInt(Math.floor(Date.now() / 1000))
      const stamp = { createdAt: at, updatedAt: at }
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, ...stamp },
      })
      for (const key of ['OWN', 'FAR'])
        await prisma.project.create({
          data: {
            id: projectId(key),
            tenantId,
            key,
            slug: `${key}-${suffix}`,
            name: key,
            ...stamp,
          },
        })
      for (const [key, count] of [
        ['OWN', 5],
        ['FAR', 1],
      ] as const)
        for (let number = 1; number <= count; number++)
          await createIssueFixture({
            data: {
              id: `iss_${key}_${number}_${suffix}`,
              tenantId,
              projectId: projectId(key),
              number,
              identifier: `${key}-${number}`,
              title: `${key} ${number}`,
              ...stamp,
            },
          })
    })

    afterAll(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('shows and claims that Issue under its parent, and stays there when the parent moves', async () => {
      const parent = await startParent()
      const own = await startChild(parent.id, 'OWN-2')
      const shared = await startChild(parent.id)
      expect(own.error).toBeNull()
      expect(own.data!.session).toMatchObject({
        parentId: parent.id,
        issueKey: 'OWN-2',
      })
      expect(shared.data!.session.issueKey).toBeNull()
      const ownId = own.data!.session.id
      const claim = [[`iss_OWN_2_${suffix}`, projectId('OWN')]]
      expect(await openClaims(ownId)).toEqual(claim)

      const moved = await update(organizationId, parent.id, {
        issueKey: 'OWN-1',
      })

      expect(moved.error).toBeNull()
      expect(moved.data!.issueKey).toBe('OWN-1')
      const children = new Map(
        moved.data!.children!.map((child) => [child.id, child.issueKey])
      )
      expect(children.get(ownId)).toBe('OWN-2')
      expect(children.get(shared.data!.session.id)).toBe('OWN-1')
      expect(await openClaims(ownId)).toEqual(claim)
      const shown = await listAgents(
        organizationId,
        parent.id,
        { userId, admin: true },
        { 'expand[]': ['data.issue'] }
      )
      expect(
        shown.data!.data.find((agent) => agent.id === ownId)
      ).toMatchObject({ issue: { key: 'OWN-2' } })
      // A session that names the Issue it is on stays as it is.
      expect(
        (await update(organizationId, ownId, { issueKey: 'OWN-2' })).data
          ?.issueKey
      ).toBe('OWN-2')
    })

    it('moves the session of the hooks on a start that names an Issue (PROJ-1511)', async () => {
      const nativeRef = `claude:${randomUUID()}`
      const hooked = await start(organizationId, {
        title: 'Claude session',
        projectKey: 'OWN',
        unplanned: true,
        nativeRef,
        identity: { harness: 'claude-code', source: 'observed' },
      })
      const id = hooked.data!.session.id
      await update(organizationId, id, {
        tasks: [{ title: 'Read the code', status: 'in_progress' }],
      })

      const named = await start(organizationId, {
        title: 'Fix the card',
        issueKey: 'OWN-5',
        nativeRef,
        identity: { role: 'orchestrator' },
      })

      expect(named.error).toBeNull()
      expect(named.data!.session).toMatchObject({
        id,
        issueKey: 'OWN-5',
        tasks: [{ title: 'Read the code' }],
      })
      expect(
        await prisma.execution.count({
          where: { tenantId, nativeRef, finishedAt: null },
        })
      ).toBe(1)
    })

    it('passes its Issue on to its own sub-agents', async () => {
      const parent = await startParent({ issueKey: 'OWN-3' })
      const child = await startChild(parent.id, 'OWN-4')
      const grandchild = await startChild(child.data!.session.id)
      expect(grandchild.data!.session.issueKey).toBe('OWN-4')
    })

    it('takes an Issue of another Project, and refuses an unknown one', async () => {
      const parent = await startParent()
      const far = await startChild(parent.id, 'FAR-1')
      expect(far.data!.session).toMatchObject({
        issueKey: 'FAR-1',
        projectId: projectId('FAR'),
        parentId: parent.id,
      })
      expect(await openClaims(far.data!.session.id)).toEqual([
        [`iss_FAR_1_${suffix}`, projectId('FAR')],
      ])
      expect((await startChild(parent.id, 'OWN-99')).error?.code).toBe(
        'agent-sessions/issue-not-found'
      )
    })

    it('refuses a parent in a Project the caller may not write', async () => {
      const parent = await startParent()
      const refused = await startChild(
        parent.id,
        'FAR-1',
        async (project) => project === projectId('FAR')
      )
      expect(refused.error?.code).toBe('agent-sessions/not-found')
    })
  }
)
