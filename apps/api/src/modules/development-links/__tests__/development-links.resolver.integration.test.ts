import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../../db/index.js'
import { resolveIssuesByIdentifiers } from '../development-links.repository.js'

const stamp = 1700000000n
const tenants = ['dlr_tenant_a', 'dlr_tenant_b']

describe.runIf(process.env.PROJECTS_GITHUB_DB_TESTS === '1')(
  'identifier resolution against real Postgres',
  () => {
    beforeAll(async () => {
      for (const [index, id] of tenants.entries()) {
        await prisma.tenant.create({
          data: { id, organizationId: `${id}_org`, createdAt: stamp, updatedAt: stamp },
        })
        await prisma.workflowState.create({
          data: { id: `${id}_ws`, tenantId: id, key: 'todo', name: 'Todo', category: 'unstarted', color: '#000', createdAt: stamp, updatedAt: stamp },
        })
        // Tenant A has key PROJ and an old key OLD; tenant B has PROJ only.
        await prisma.project.create({
          data: { id: `${id}_p`, tenantId: id, name: 'P', key: 'PROJ', slug: 'p', createdAt: stamp, updatedAt: stamp },
        })
        await prisma.issue.create({
          data: { id: `${id}_i1`, tenantId: id, projectId: `${id}_p`, number: 1, identifier: 'PROJ-1', title: 't', workflowStateId: `${id}_ws`, createdAt: stamp, updatedAt: stamp },
        })
        if (index === 0)
          await prisma.issueIdentifierAlias.create({
            data: { id: `${id}_alias`, tenantId: id, issueId: `${id}_i1`, identifier: 'OLD-7', createdAt: stamp },
          })
      }
    })
    afterAll(async () => {
      for (const id of tenants) await prisma.tenant.delete({ where: { id } })
      await disconnectDb()
    })

    it('resolves keys and aliases in one call and keeps tenants apart', async () => {
      const a = await resolveIssuesByIdentifiers('dlr_tenant_a', ['PROJ-1', 'OLD-7'])
      expect(a.get('PROJ-1')?.id).toBe('dlr_tenant_a_i1')
      expect(a.get('OLD-7')?.id).toBe('dlr_tenant_a_i1')
      const b = await resolveIssuesByIdentifiers('dlr_tenant_b', ['PROJ-1', 'OLD-7'])
      expect(b.get('PROJ-1')?.id).toBe('dlr_tenant_b_i1')
      expect(b.has('OLD-7')).toBe(false)
    })

    it('ignores prefixes that are not project keys', async () => {
      const result = await resolveIssuesByIdentifiers('dlr_tenant_a', ['UTF-8', 'SHA-256', 'PROJ-1', 'PROJ-99'])
      expect([...result.keys()]).toEqual(['PROJ-1'])
    })
  }
)
