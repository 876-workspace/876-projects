import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { prisma } from '../../../db/index.js'
import * as repository from '../issues.repository.js'

const tenantId = 'prjten_issue_allocator_test'
const stateId = 'wfs_issue_allocator_test'
describe.runIf(process.env.PROJECTS_ISSUES_DB_TESTS === '1')(
  'Issue persistence allocator',
  () => {
    beforeAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: 'org_issue_allocator_test',
          createdAt: 1n,
          updatedAt: 1n,
        },
      })
      await prisma.workflowState.create({
        data: {
          id: stateId,
          tenantId,
          key: 'todo',
          name: 'Todo',
          category: 'unstarted',
          color: '#64748b',
          isDefault: true,
          createdAt: 1n,
          updatedAt: 1n,
        },
      })
    })
    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
    })
    it('allocates and persists 50 distinct Issue identities under concurrent transactions', async () => {
      const issues = await Promise.all(
        Array.from({ length: 50 }, (_, i) =>
          repository.transaction(async (tx) => {
            const allocation = await tx.allocateWorkspaceIssueNumber(tenantId)
            if (!allocation) throw new Error('Workspace allocation failed')
            const issue = await tx.createIssue({
              id: `iss_allocator_${i}`,
              tenantId,
              projectId: null,
              number: allocation.number,
              identifier: `${allocation.key}-${allocation.number}`,
              title: `Concurrent ${i}`,
              status: 'todo',
              workflowStateId: stateId,
              typeKey: 'task',
              priority: 'none',
              position: 0,
              createdAt: 1n,
              updatedAt: 1n,
            })
            await tx.createEvent({
              id: `ise_allocator_${i}`,
              tenantId,
              issueId: issue.id,
              actorType: 'agent',
              actorId: 'allocator-test',
              type: 'created',
              createdAt: 1n,
            })
            return issue
          })
        )
      )
      expect(new Set(issues.map((i) => i.identifier)).size).toBe(50)
      expect(new Set(issues.map((i) => i.number)).size).toBe(50)
      expect(await prisma.issue.count({ where: { tenantId } })).toBe(50)
      expect(
        await prisma.activityEvent.count({
          where: { tenantId, eventType: 'issue.created' },
        })
      ).toBe(50)
    }, 90_000)
  }
)
