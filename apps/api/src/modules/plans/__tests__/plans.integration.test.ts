import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import type { ServiceResult } from '../../../http/result.js'
import * as plans from '../plans.service.js'
import * as planLineage from '../lineage.service.js'
import {
  listReaderPages,
  searchDocs,
} from '../../docs/docs.reads.repository.js'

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
      if (!plan) throw new Error('Created Plan row is missing')
      expect(plan.kind).toBe('exploration')
      const slugLookup = await plans.retrieve(
        organizationId,
        projectId,
        plan.key
      )
      expect(slugLookup.error?.code).toBe('projects/plan-not-found')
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

    it('serializes concurrent updates to one winner with unique revision numbers', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Race plan',
          kind: 'exploration',
          body: 'Base',
          authorUserId: 'usr_human',
        })
      )
      const token = created.page.currentRevisionId ?? ''

      const racing = await Promise.all(
        [
          { title: 'Concurrent one', body: 'Write one' },
          { title: 'Concurrent two', body: 'Write two' },
        ].map((write) =>
          plans.update(organizationId, projectId, created.id, {
            ...write,
            expectedRevisionId: token,
            authorUserId: 'usr_human',
          })
        )
      )
      const winners = racing.filter((result) => !result.error)
      const losers = racing.filter((result) => result.error)
      expect(winners).toHaveLength(1)
      expect(losers).toHaveLength(1)
      expect(losers[0]!.error?.code).toBe('projects/plan-revision-conflict')
      expect(winners[0]!.data.page.title).toContain('Concurrent')

      const stored = await prisma.plan.findUnique({
        where: { id: created.id },
        select: { currentRevisionId: true },
      })
      expect(stored?.currentRevisionId).toBe(
        winners[0]!.data.page.currentRevisionId
      )

      const revisions = await prisma.planRevision.findMany({
        where: { planId: created.id },
        select: { number: true, bodyMarkdown: true },
        orderBy: { number: 'asc' },
      })
      expect(revisions.map((row) => row.number)).toEqual([1, 2])
      // The losing write produced no partial revision and the winner is a
      // complete immutable snapshot, not an edit of the base row.
      expect(revisions[0]!.bodyMarkdown).toBe('Base')
      expect(revisions[1]!.bodyMarkdown).toContain('Write')

      const later = data(
        await plans.update(organizationId, projectId, created.id, {
          body: 'Third',
          expectedRevisionId: stored?.currentRevisionId ?? '',
          authorUserId: 'usr_human',
        })
      )
      expect(later.page.currentRevisionId).not.toBe(stored?.currentRevisionId)
      const finalRevisions = await prisma.planRevision.findMany({
        where: { planId: created.id },
        select: { number: true },
      })
      expect(
        finalRevisions.map((row) => row.number).sort((a, b) => a - b)
      ).toEqual([1, 2, 3])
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

    it('rejects invalid status transitions without adding a revision', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Transition plan',
          kind: 'exploration',
          body: 'Body',
          authorUserId: 'usr_human',
        })
      )

      const invalid = await plans.update(
        organizationId,
        projectId,
        created.id,
        {
          status: 'completed',
          expectedRevisionId: created.page.currentRevisionId ?? '',
          authorUserId: 'usr_human',
        }
      )
      expect(invalid.error?.code).toBe('projects/invalid-request')

      const unchanged = data(
        await plans.retrieve(organizationId, projectId, created.id)
      )
      expect(unchanged.status).toBe('draft')
      expect(unchanged.page.currentRevisionId).toBe(
        created.page.currentRevisionId
      )
      expect(
        await prisma.planRevision.count({ where: { planId: created.id } })
      ).toBe(1)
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
        'plan_doesnotexist'
      )
      expect(missing.error?.code).toBe('projects/plan-not-found')
    })

    it('surfaces null Plan status as corrupted canonical data', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Corrupt status plan',
          kind: 'exploration',
          body: 'Body',
          authorUserId: 'usr_human',
        })
      )
      await prisma.plan.update({
        where: { id: created.id },
        data: { status: null },
      })

      await expect(
        plans.retrieve(organizationId, projectId, created.id)
      ).rejects.toThrow('Invalid canonical Plan status: null')
      await expect(
        plans.list(organizationId, projectId, { limit: 10 })
      ).rejects.toThrow('Invalid canonical Plan status: null')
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

    it('finds a Plan-only phrase in Plans search and keeps it out of Docs reader paths', async () => {
      const phrase = `plan-phrase-${randomUUID().slice(0, 12)}`
      data(
        await plans.create(organizationId, projectId, {
          title: 'Harness regression plan',
          kind: 'exploration',
          body: `Admission windows operate on the ${phrase} protocol.`,
          authorUserId: 'usr_human',
        })
      )

      const planHits = data(
        await plans.list(organizationId, projectId, {
          limit: 10,
          q: phrase,
        })
      )
      expect(planHits.items).toHaveLength(1)
      expect(planHits.items[0]!.title).toContain('Harness regression')

      const docsPhrase = `docs-phrase-${randomUUID().slice(0, 12)}`
      const docsPage = await prisma.docsPage.create({
        data: {
          id: generateId('docsPage'),
          tenantId,
          projectId,
          key: 'plan-boundary/trap',
          title: `Navigating ${docsPhrase}`,
          summary: `Explains durable software rules around ${docsPhrase}.`,
          mode: 'overview',
          audience: 'developer',
          publishedRevisionId: generateId('docsRevision'),
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: docsPage.id,
          key: 'reference',
          title: `Reference`,
          order: 1,
          owner: 'generated-openapi',
          bodyMarkdown: `Irrelevant durable section body mentioning ${docsPhrase}.`,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.docsAlias.create({
        data: {
          id: generateId('docsAlias'),
          tenantId,
          projectId,
          alias: `boundary-${docsPhrase}`,
          pageId: docsPage.id,
          createdAt: stamp,
        },
      })

      const noPlanHits = data(
        await plans.list(organizationId, projectId, {
          limit: 10,
          q: docsPhrase,
        })
      )
      expect(noPlanHits.items).toHaveLength(0)

      const readerPages = await listReaderPages(tenantId, projectId)
      expect(
        readerPages.some((reader) => reader.title.includes(docsPhrase))
      ).toBe(true)
      expect(readerPages.some((reader) => reader.title.includes(phrase))).toBe(
        false
      )

      const hits = await searchDocs(tenantId, projectId, phrase)
      expect(hits.pages).toEqual([])
      expect(hits.aliasPages).toEqual([])
      expect(hits.entityPages).toEqual([])
      expect(hits.sourcePages).toEqual([])
      expect(hits.sections).toEqual([])

      await prisma.docsPage.delete({ where: { id: docsPage.id } })
    })

    it('supersedes an Issue plan and records a plan.superseded IssueEvent under live CHECK constraints', async () => {
      const issueId = generateId('issue')
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'PLN-1',
          title: 'Plan supersession target',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const first = data(
        await plans.create(organizationId, projectId, {
          title: 'Original issue plan',
          kind: 'exploration',
          body: '# Original',
          authorUserId: 'usr_human',
          associations: [
            { targetType: 'issue', targetId: issueId, relation: 'plans' },
          ],
        })
      )
      const second = data(
        await plans.create(organizationId, projectId, {
          title: 'Replacement issue plan',
          kind: 'exploration',
          body: '# Replacement',
          authorUserId: 'usr_human',
        })
      )

      const superseded = data(
        await planLineage.supersede(organizationId, projectId, second.id, {
          predecessorIds: [first.id],
          targetType: 'issue',
          targetId: issueId,
          reason: 'Updated architecture',
          authorUserId: 'usr_human',
        })
      )
      expect(superseded.successorId).toBe(second.id)

      const issueEvent = await prisma.issueEvent.findFirstOrThrow({
        where: { tenantId, issueId, type: 'plan.superseded' },
      })
      expect(issueEvent.toValue).toBe(second.id)

      const association = await prisma.planAssociation.findFirstOrThrow({
        where: {
          tenantId,
          planId: second.id,
          relation: 'supersedes',
          targetId: first.id,
        },
      })
      expect(association.scopeTargetType).toBe('issue')
      expect(association.scopeTargetId).toBe(issueId)
    })
  }
)
