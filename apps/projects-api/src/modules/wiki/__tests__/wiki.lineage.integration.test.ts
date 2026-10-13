import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { planCreateSchema } from '@876/projects/contracts'
import * as plans from '../wiki.plans.service.js'
import * as lineage from '../wiki.lineage.service.js'
import * as wiki from '../wiki.service.js'

describe.runIf(process.env.PROJECTS_WIKI_DB_TESTS === '1')(
  'plan supersession persistence',
  () => {
    let tenantId: string
    let projectId: string
    let issueId: string
    let org: string
    beforeEach(async () => {
      tenantId = generateId('tenant')
      projectId = generateId('project')
      issueId = generateId('issue')
      org = `lineage-${randomUUID()}`
      const now = 1791900000n
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: org,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'LINE',
          slug: org,
          name: 'Lineage',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.issue.create({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'LINE-1',
          title: 'Structured plans',
          createdAt: now,
          updatedAt: now,
        },
      })
    })
    afterEach(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)
    async function plan(
      title: string,
      relation: 'plans' | 'primary_plan' = 'plans'
    ) {
      const result = await plans.create(
        org,
        projectId,
        planCreateSchema.parse({
          title,
          body: `Requirements for ${title}`,
          kind: 'project',
          associations: [{ targetType: 'issue', targetId: issueId, relation }],
          authorUserId: 'human',
        })
      )
      if (result.error) throw new Error(JSON.stringify(result.error))
      return result.data
    }
    it('preserves revisions, replaces the primary and records lineage/activity without a Run or comment', async () => {
      const old = await plan('Software understanding')
      const successor = await plan('Structured software understanding')
      const oldRevision = old.page.currentRevisionId
      const result = await lineage.supersede(org, projectId, successor.id, {
        predecessorIds: [old.id],
        targetType: 'issue',
        targetId: issueId,
        reason: 'Adds structured evidence',
        authorUserId: 'human',
      })
      expect(result.error).toBeNull()
      expect(result.data).toMatchObject({
        successorId: successor.id,
        predecessorIds: [old.id],
        provenance: {
          principalUserId: 'human',
          actorKind: 'human',
          attestation: 'declared',
        },
      })
      const oldAfter = await wiki.retrievePage(org, projectId, old.id)
      expect(oldAfter.data?.currentRevisionId).toBe(oldRevision)
      expect(oldAfter.data?.body).toBe(old.page.body)
      const summaries = await wiki.listPageSummaries(org, projectId, {
        issueId,
      })
      expect(
        summaries.data?.items.find((item) => item.id === old.id)?.planStanding
      ).toBe('previous')
      expect(
        summaries.data?.items.find((item) => item.id === successor.id)
          ?.planStanding
      ).toBe('current')
      expect(
        await prisma.wikiPageAssociation.count({
          where: { tenantId, relation: 'primary_plan' },
        })
      ).toBe(1)
      expect(
        await prisma.issueEvent.count({
          where: { tenantId, type: 'plan.superseded' },
        })
      ).toBe(1)
      expect(await prisma.run.count({ where: { tenantId } })).toBe(0)
      expect(await prisma.comment.count({ where: { tenantId } })).toBe(0)
      const reverse = await lineage.supersede(org, projectId, old.id, {
        predecessorIds: [successor.id],
        targetType: 'issue',
        targetId: issueId,
        authorUserId: 'human',
      })
      expect(reverse.error?.description).toContain('Previous plans cannot')
    })
    it('rejects a second primary and preserves the original selection', async () => {
      const current = await plan('Canonical plan', 'primary_plan')
      const other = await plan('Supporting plan')
      const result = await plans.linksUpdate(
        org,
        projectId,
        other.id,
        [{ targetType: 'issue', targetId: issueId, relation: 'primary_plan' }],
        'human'
      )
      expect(result.error?.description).toContain('Supersede it or attach')
      expect(
        (
          await prisma.wikiPageAssociation.findFirst({
            where: { tenantId, relation: 'primary_plan' },
          })
        )?.pageId
      ).toBe(current.id)
    })
    it('rejects unrelated predecessors atomically', async () => {
      const old = await plan('Old plan')
      const successor = await plan('New plan')
      const result = await lineage.supersede(org, projectId, successor.id, {
        predecessorIds: [old.id],
        targetType: 'issue',
        targetId: 'foreign-issue',
        authorUserId: 'human',
      })
      expect(result.error).not.toBeNull()
      expect(
        await prisma.wikiPlanSupersession.count({ where: { tenantId } })
      ).toBe(0)
      expect(
        await prisma.wikiPageAssociation.count({
          where: { tenantId, relation: 'primary_plan' },
        })
      ).toBe(0)
    })
    it('retains primary-only predecessors across a supersession chain', async () => {
      const first = await plan('First plan', 'primary_plan')
      const second = await plan('Second plan')
      const third = await plan('Third plan')
      for (const [predecessor, successor] of [
        [first, second],
        [second, third],
      ] as const) {
        const result = await lineage.supersede(org, projectId, successor.id, {
          predecessorIds: [predecessor.id],
          targetType: 'issue',
          targetId: issueId,
          authorUserId: 'human',
        })
        expect(result.error).toBeNull()
      }
      const summaries = await wiki.listPageSummaries(org, projectId, {
        issueId,
      })
      expect(
        summaries.data?.items.map((item) => [item.id, item.planStanding]).sort()
      ).toEqual(
        [
          [first.id, 'previous'],
          [second.id, 'previous'],
          [third.id, 'current'],
        ].sort()
      )
    })
    it('serializes concurrent primary attachments and returns guidance to the loser', async () => {
      const results = await Promise.all(
        ['First', 'Second'].map((title) =>
          plans.create(
            org,
            projectId,
            planCreateSchema.parse({
              title,
              body: 'Requirements',
              kind: 'project',
              associations: [
                {
                  targetType: 'issue',
                  targetId: issueId,
                  relation: 'primary_plan',
                },
              ],
            })
          )
        )
      )
      expect(results.filter((result) => result.data)).toHaveLength(1)
      expect(
        results.find((result) => result.error)?.error?.description
      ).toContain('Supersede it or attach')
      expect(
        await prisma.wikiPageAssociation.count({
          where: { tenantId, relation: 'primary_plan' },
        })
      ).toBe(1)
    })
    it('records merges as one scoped lineage record', async () => {
      const first = await plan('First')
      const second = await plan('Second')
      const successor = await plan('Merged understanding')
      const result = await lineage.supersede(org, projectId, successor.id, {
        predecessorIds: [first.id, second.id],
        targetType: 'issue',
        targetId: issueId,
        authorUserId: 'human',
      })
      expect(result.data?.predecessorIds).toEqual([first.id, second.id])
      expect(
        await prisma.wikiPlanSupersession.count({ where: { tenantId } })
      ).toBe(1)
    })
  }
)
