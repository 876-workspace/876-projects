import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import type { ServiceResult } from '../../../http/result.js'
import * as plans from '../plans.service.js'

function data<T>(result: ServiceResult<T>): T {
  if (result.error) throw new Error(JSON.stringify(result.error))
  return result.data
}

describe.runIf(process.env.PROJECTS_PLANS_DB_TESTS === '1')(
  'plans persistence',
  () => {
    let tenantId: string
    let organizationId: string
    let projectId: string
    const stamp = 1792199000n

    beforeEach(async () => {
      const suffix = randomUUID()
      tenantId = generateId('tenant')
      organizationId = `plans-org-${suffix}`
      projectId = generateId('project')
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'PLN',
          slug: suffix,
          name: 'Plans',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    })

    afterEach(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)

    async function wikiTablesExist(): Promise<boolean> {
      const rows = await prisma.$queryRaw<{ present: boolean }[]>`
        SELECT to_regclass('projects_wiki_pages') IS NOT NULL
          OR to_regclass('projects_wiki_revisions') IS NOT NULL AS present
      `
      return rows[0]?.present ?? true
    }

    it('creates and retrieves plans on Plans tables without Wiki or Docs rows', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Cutover plan',
          kind: 'exploration',
          body: '# Cutover',
          authorUserId: 'usr_human',
        })
      )

      expect(created.id).toBeTruthy()
      expect(created.page.currentRevisionId).toBeTruthy()

      const retrieved = data(
        await plans.retrieve(organizationId, projectId, created.id)
      )
      expect(retrieved.title).toBe('Cutover plan')
      expect(retrieved.page.body).toBe('# Cutover')

      const plan = await prisma.plan.findUnique({
        where: { id: created.id },
      })
      expect(plan?.kind).toBe('exploration')
      const revisions = await prisma.planRevision.count({
        where: { planId: created.id },
      })
      expect(revisions).toBe(1)
      const docsPages = await prisma.docsPage.count({
        where: { tenantId, projectId },
      })
      expect(docsPages).toBe(0)
      const docsRevisions = await prisma.docsRevision.count({
        where: { tenantId, projectId },
      })
      expect(docsRevisions).toBe(0)
      expect(await wikiTablesExist()).toBe(false)
    })

    it('writes a new revision on update and keeps history', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Revisioned plan',
          kind: 'exploration',
          body: 'First',
          authorUserId: 'usr_human',
        })
      )

      const updated = data(
        await plans.update(organizationId, projectId, created.id, {
          body: 'Second',
          expectedRevisionId: created.page.currentRevisionId ?? '',
          authorUserId: 'usr_human',
        })
      )
      expect(updated.page.body).toBe('Second')
      expect(updated.page.currentRevisionId).not.toBe(
        created.page.currentRevisionId
      )

      const history = data(
        await plans.history(organizationId, projectId, created.id, {
          limit: 10,
        })
      )
      expect(history.items).toHaveLength(2)
      expect(history.hasMore).toBe(false)
    })

    it('rejects stale and missing concurrency tokens', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Token plan',
          kind: 'exploration',
          body: 'Body',
          authorUserId: 'usr_human',
        })
      )

      const stale = await plans.update(organizationId, projectId, created.id, {
        body: 'Stale write',
        expectedRevisionId: 'wrv_stale',
        authorUserId: 'usr_human',
      })
      expect(stale.error?.code).toBe('projects/plan-revision-conflict')

      const missing = await plans.update(
        organizationId,
        projectId,
        created.id,
        { body: 'Untokened write', authorUserId: 'usr_human' }
      )
      expect(missing.error?.code).toBe('projects/plan-revision-conflict')

      const unchanged = data(
        await plans.retrieve(organizationId, projectId, created.id)
      )
      expect(unchanged.page.body).toBe('Body')
      expect(unchanged.page.currentRevisionId).toBe(
        created.page.currentRevisionId
      )
    })

    it('inherits the latest snapshot on metadata-only updates', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Status plan',
          kind: 'exploration',
          body: 'Kept body',
          authorUserId: 'usr_human',
        })
      )

      const updated = data(
        await plans.update(organizationId, projectId, created.id, {
          status: 'active',
          expectedRevisionId: created.page.currentRevisionId ?? '',
          authorUserId: 'usr_human',
        })
      )
      expect(updated.page.body).toBe('Kept body')
    })

    it('lists plan summaries and reports unknown pages', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Listed plan',
          kind: 'exploration',
          body: 'Body',
          authorUserId: 'usr_human',
        })
      )

      const listed = data(
        await plans.list(organizationId, projectId, {
          limit: 10,
        })
      )
      expect(listed.items.map((item) => item.id)).toContain(created.id)
      expect(listed.hasMore).toBe(false)

      const missing = await plans.retrieve(
        organizationId,
        projectId,
        'wpg_doesnotexist'
      )
      expect(missing.error?.code).toBe('projects/plan-not-found')
    })

    it('breaks list updatedAt ties on the plan id', async () => {
      const first = data(
        await plans.create(organizationId, projectId, {
          title: 'First plan',
          kind: 'exploration',
          body: 'Body',
          authorUserId: 'usr_human',
        })
      )
      const second = data(
        await plans.create(organizationId, projectId, {
          title: 'Second plan',
          kind: 'exploration',
          body: 'Body',
          authorUserId: 'usr_human',
        })
      )
      await prisma.plan.updateMany({
        where: { tenantId, projectId },
        data: { updatedAt: stamp },
      })

      const listed = data(
        await plans.list(organizationId, projectId, { limit: 10 })
      )
      expect(listed.items.map((item) => item.id)).toEqual(
        [first.id, second.id].sort().reverse()
      )
    })

    it('rejects invalid association targets as client errors', async () => {
      const result = await plans.create(organizationId, projectId, {
        title: 'Linked plan',
        kind: 'exploration',
        body: 'Body',
        associations: [
          {
            targetType: 'issue',
            targetId: 'iss_doesnotexist',
            relation: 'plans',
          },
        ],
        authorUserId: 'usr_human',
      })
      expect(result.error?.code).toBe('projects/invalid-request')
    })

    it('isolates plans across tenants', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Tenant plan',
          kind: 'exploration',
          body: 'Body',
          authorUserId: 'usr_human',
        })
      )

      const otherTenantId = generateId('tenant')
      const otherOrg = `plans-org-${randomUUID()}`
      await prisma.tenant.create({
        data: {
          id: otherTenantId,
          organizationId: otherOrg,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const otherProjectId = generateId('project')
      await prisma.project.create({
        data: {
          id: otherProjectId,
          tenantId: otherTenantId,
          key: 'PLN2',
          slug: randomUUID(),
          name: 'Other',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })

      try {
        const foreign = await plans.retrieve(
          otherOrg,
          otherProjectId,
          created.id
        )
        expect(foreign.error?.code).toBe('projects/plan-not-found')
        const foreignList = data(
          await plans.list(otherOrg, otherProjectId, { limit: 10 })
        )
        expect(foreignList.items).toHaveLength(0)
      } finally {
        await prisma.tenant.delete({ where: { id: otherTenantId } })
      }
    })
  }
)
