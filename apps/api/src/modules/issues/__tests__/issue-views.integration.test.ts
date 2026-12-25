import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { encodeFilterParam, type ViewCondition } from '@876/projects/views'

import { prisma } from '../../../db/index.js'
import * as initiatives from '../../initiatives/initiatives.service.js'
import * as listViews from '../../list-views/list-views.service.js'
import type { ListViewer } from '../../list-views/list-views.access.js'
import * as projects from '../../projects/projects.service.js'
import * as tenants from '../../tenants/index.js'
import { initiativeViewFields } from '../../initiatives/initiative-view.js'
import { listOrganizationGoals } from '../../work-structure/goal-list.service.js'
import { goalViewFields } from '../../work-structure/goal-view.js'
import { viewOptions } from '../../list-views/view-options.service.js'
import { counts } from '../issue-view-reads.js'
import { readIssueNeighbours } from '../issue-neighbours.js'
import * as service from '../issues.service.js'

const org = 'org_issue_views_integration_test'
const otherOrg = 'org_issue_views_integration_other'
const actor = { type: 'agent' as const, id: 'views-test' }
let tenantId: string
let projectId: string
let hiddenProjectId: string
let foreignProjectId: string

const viewer = (userId: string): ListViewer => ({
  userId,
  permissions: [],
  readableProjectIds: null,
})

const where = (...conditions: ViewCondition[]) =>
  encodeFilterParam({ logic: 'and', conditions })

async function tenantWithProject(organizationId: string, key: string) {
  await prisma.tenant.deleteMany({ where: { organizationId } })
  const tenant = await tenants.ensure(organizationId, { onboarding: true })
  expect(tenant.error).toBeNull()
  const project = await addProject(tenant.data!.id, key)
  return { tenantId: tenant.data!.id, projectId: project }
}

async function addProject(
  tenant: string,
  key: string,
  targetDate: number | null = null
) {
  const id = `prj_views_${tenant}_${key}`
  await prisma.project.create({
    data: {
      id,
      tenantId: tenant,
      name: `Project ${key}`,
      key,
      slug: key.toLowerCase(),
      targetDate,
      createdAt: 1,
      updatedAt: 1,
    },
  })
  return id
}

/** Every ID a list gives when read two at a time from the start. */
async function walk(
  page: (after: string | undefined) => Promise<{
    items: Array<{ id: string }>
    hasMore: boolean
  }>
) {
  const seen: string[] = []
  let after: string | undefined
  for (let turn = 0; turn < 50; turn += 1) {
    const next = await page(after)
    seen.push(...next.items.map((item) => item.id))
    if (!next.hasMore) return seen
    after = next.items.at(-1)!.id
  }
  throw new Error('Paging did not end.')
}

describe.runIf(process.env.PROJECTS_ISSUES_DB_TESTS === '1')(
  'List views in PostgreSQL',
  () => {
    const issueIds: string[] = []

    beforeAll(async () => {
      ;({ tenantId, projectId } = await tenantWithProject(org, 'VIEWA'))
      hiddenProjectId = await addProject(tenantId, 'VIEWB', 2_000_000_000)
      ;({ projectId: foreignProjectId } = await tenantWithProject(
        otherOrg,
        'VIEWC'
      ))
      const priorities = ['low', 'urgent', 'none', 'high', 'medium'] as const
      for (const [index, priority] of priorities.entries()) {
        const made = await service.create(
          org,
          { title: `Issue ${index}`, priority, projectId },
          { actor }
        )
        expect(made.error).toBeNull()
        issueIds.push(made.data!.id)
      }
      const hidden = await service.create(
        org,
        { title: 'Hidden', projectId: hiddenProjectId },
        { actor }
      )
      expect(hidden.error).toBeNull()
      const foreign = await service.create(
        otherOrg,
        { title: 'Foreign', projectId: foreignProjectId },
        { actor }
      )
      expect(foreign.error).toBeNull()
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({
        where: { organizationId: { in: [org, otherOrg] } },
      })
    })

    it('cannot reach another tenant through a filter', async () => {
      const result = await service.list(org, {
        view: 'system:all',
        filter: where({
          field: 'project',
          operator: 'has-any',
          value: [foreignProjectId],
        }),
      })
      expect(result.error).toBeNull()
      expect(result.data!.items).toEqual([])
      expect(result.data!.totalCount).toBe(0)
    })

    it('keeps the request scope outside the filter', async () => {
      const result = await service.list(
        org,
        {
          view: 'system:all',
          filter: where({
            field: 'project',
            operator: 'has-any',
            value: [hiddenProjectId],
          }),
        },
        undefined,
        { readableProjectIds: [projectId] }
      )
      expect(result.error).toBeNull()
      expect(result.data!.items).toEqual([])
    })

    it('refuses a bad filter instead of listing everything', async () => {
      const result = await service.list(org, { filter: 'bm90LWEtZmlsdGVy' })
      expect(result.data).toBeNull()
      expect(result.error!.code).toBe('views/invalid-filter')
    })

    it('refuses an older field beside a view', async () => {
      const result = await service.list(org, {
        view: 'system:all',
        priority: 'high',
      })
      expect(result.error!.code).toBe('views/invalid-query')
    })

    it.each(['priority', '-priority', 'position', '-updatedAt', 'createdAt'])(
      'pages sort %s without repeating or losing an Issue',
      async (sort) => {
        const query = { view: 'system:all', sort, limit: 2 }
        const whole = await service.list(org, { ...query, limit: 100 })
        expect(whole.error).toBeNull()
        const expected = whole.data!.items.map((item) => item.id)
        expect(expected).toHaveLength(6)

        const forward = await walk(async (after) => {
          const result = await service.list(org, {
            ...query,
            ...(after ? { starting_after: after } : {}),
          })
          return result.data!
        })
        expect(forward).toEqual(expected)

        const back = await service.list(org, {
          ...query,
          ending_before: expected[4],
        })
        expect(back.data!.items.map((item) => item.id)).toEqual(
          expected.slice(2, 4)
        )
      }
    )

    it('sorts priority by rank across pages', async () => {
      const result = await service.list(org, {
        view: 'system:all',
        sort: 'priority',
        filter: where({
          field: 'project',
          operator: 'has-any',
          value: [projectId],
        }),
        limit: 2,
      })
      expect(result.data!.items.map((item) => item.priority)).toEqual([
        'urgent',
        'high',
      ])
    })

    it('steps through 60 Issues on three pages, each once', async () => {
      const project = await addProject(tenantId, 'VIEWD')
      const cycle = 'cyc_views_steps'
      const priorities = ['urgent', 'high', 'medium', 'low', 'none'] as const
      await prisma.cycle.create({
        data: {
          id: cycle,
          tenantId,
          projectId: project,
          name: 'Steps',
          number: 1,
          startsAt: 1,
          endsAt: 2,
          createdAt: 1,
          updatedAt: 1,
        },
      })
      for (let index = 0; index < 60; index += 1)
        await service.create(
          org,
          {
            title: `Step ${index}`,
            projectId: project,
            priority: priorities[index % 5],
            ...(index < 3 ? { cycleId: cycle } : {}),
          },
          { actor }
        )
      const query = { view: 'system:active', sort: 'priority', project }
      const pages: string[][] = []
      let after: string | undefined
      do {
        const page = await service.list(org, {
          ...query,
          limit: 20,
          ...(after ? { starting_after: after } : {}),
        })
        pages.push(page.data!.items.map((item) => item.id))
        after = page.data!.hasMore ? pages.at(-1)!.at(-1) : undefined
      } while (after)
      expect(pages.map((page) => page.length)).toEqual([20, 20, 20])
      const order = pages.flat()
      expect(new Set(order).size).toBe(60)

      // The step after a page's last row is the next page's first row.
      const step = await readIssueNeighbours(order[19]!, (cursor) =>
        service.list(org, { ...query, ...cursor, limit: 1 })
      )
      expect(step.data).toMatchObject({
        previous: { id: order[18] },
        next: { id: order[20] },
      })

      // A cycle's own list is a scope beside the view, for rows and counts.
      const inCycle = await service.list(org, {
        view: 'system:all',
        cycleId: cycle,
      })
      expect(inCycle.data!.totalCount).toBe(3)
      const counted = await counts(
        org,
        { views: 'all', cycleId: cycle },
        {},
        viewer('user_a')
      )
      expect(counted.data).toMatchObject({ data: [{ count: 3 }] })
      await prisma.issue.deleteMany({ where: { projectId: project } })
      await prisma.project.delete({ where: { id: project } })
    })

    it("hides another person's private view and checks revisions", async () => {
      const made = await listViews.create(
        org,
        {
          resource: 'projects.issues',
          name: 'Mine only',
          description: '',
          visibility: 'private',
          definition: {
            filter: {
              logic: 'and',
              conditions: [
                { field: 'priority', operator: 'is-any-of', value: ['urgent'] },
              ],
            },
          },
        },
        viewer('user_owner')
      )
      expect(made.error).toBeNull()
      const ref = `saved:${made.data!.id}`

      const own = await service.list(
        org,
        { view: ref },
        undefined,
        {},
        viewer('user_owner')
      )
      expect(own.data!.items.map((item) => item.priority)).toEqual(['urgent'])

      const other = await service.list(
        org,
        { view: ref },
        undefined,
        {},
        viewer('user_other')
      )
      expect(other.data).toBeNull()
      expect(other.error!.httpStatus).toBe(404)

      const changed = await listViews.update(
        org,
        made.data!.id,
        { name: 'Renamed', expectedRevision: 1 },
        viewer('user_owner')
      )
      expect(changed.data!.revision).toBe(2)
      const stale = await listViews.update(
        org,
        made.data!.id,
        { name: 'Stale', expectedRevision: 1 },
        viewer('user_owner')
      )
      expect(stale.error!.httpStatus).toBe(409)
    })

    it('counts the standard views and each group value', async () => {
      const byView = await counts(
        org,
        { views: 'active,all,completed' },
        {},
        viewer('user_owner')
      )
      expect(byView.data).toMatchObject({
        object: 'view_counts',
        data: [
          { view: 'system:active', count: 6 },
          { view: 'system:all', count: 6 },
          { view: 'system:completed', count: 0 },
        ],
      })
      for (const group of ['priority', 'status', 'category', 'project']) {
        const grouped = await counts(
          org,
          { view: 'system:all', group },
          {},
          viewer('user_owner')
        )
        expect(grouped.error).toBeNull()
        const data = grouped.data!.data as Array<{ count: number }>
        expect(data.reduce((sum, row) => sum + row.count, 0)).toBe(6)
      }
      const all = { projectIds: null, teamIds: undefined }
      const mine = { ...all, projectIds: new Set([projectId]) }
      const own = [{ value: projectId, label: 'Project VIEWA' }]
      const search = { record: 'project' as const, q: 'project view' }
      const found = await viewOptions(org, search, mine)
      expect(found.data!.data).toEqual(own)
      // Naming IDs keeps the caller's scope and never crosses tenants.
      const ids = [projectId, hiddenProjectId, foreignProjectId]
      const named = await viewOptions(org, { record: 'project', ids }, mine)
      expect(named.data!.data).toEqual(own)
      const wide = await viewOptions(org, { record: 'project', ids }, all)
      expect(wide.data!.data.map((option) => option.value).sort()).toEqual(
        [projectId, hiddenProjectId].sort()
      )
    })

    it('names only the Teams the caller may read', async () => {
      for (const name of ['Open', 'Secret'])
        await prisma.team.create({
          data: {
            id: `tem_views_${name}`,
            tenantId,
            name,
            key: `VW${name.slice(0, 1)}`,
            slug: `views-${name.toLowerCase()}`,
            createdAt: 1,
            updatedAt: 1,
          },
        })
      const readable = ['tem_views_Open']
      const goals = await goalViewFields(org, readable)
      const initiative = await initiativeViewFields(org, readable)
      for (const [result, field] of [
        [goals, 'team'],
        [initiative, 'leadTeam'],
      ] as const)
        expect(
          result.data!.data.find((item) => item.id === field)!.options
        ).toEqual([{ value: 'tem_views_Open', label: 'Open' }])
    })

    it('runs Project, Goal and Initiative views with empty sort values', async () => {
      for (const [index, targetDate] of [null, 100, 200].entries()) {
        await addProject(tenantId, `VIEWP${index}`, targetDate)
        await prisma.goal.create({
          data: {
            id: `ms_views_${index}`,
            tenantId,
            projectId,
            key: `G${index}`,
            name: `Goal ${index}`,
            targetDate,
            createdAt: index,
            updatedAt: index,
          },
        })
        await prisma.initiative.create({
          data: {
            id: `ini_views_${index}`,
            tenantId,
            name: `Initiative ${index}`,
            slug: `initiative-${index}`,
            targetDate,
            createdAt: index,
            updatedAt: index,
          },
        })
      }
      const query = { view: 'system:all', sort: 'targetDate', limit: 2 }
      const after = (id: string | undefined) =>
        id ? { ...query, starting_after: id } : query

      const projectIds = await walk(async (id) => {
        const result = await projects.list(org, after(id))
        expect(result.error).toBeNull()
        return result.data!
      })
      // Onboarding makes a Project of its own, so count what the tenant has.
      const total = await prisma.project.count({ where: { tenantId } })
      expect(new Set(projectIds).size).toBe(total)
      expect(projectIds).toHaveLength(total)

      const goalIds = await walk(async (id) => {
        const result = await listOrganizationGoals(org, after(id))
        expect(result.error).toBeNull()
        return result.data!
      })
      expect([...goalIds].sort()).toEqual([
        'ms_views_0',
        'ms_views_1',
        'ms_views_2',
      ])

      const initiativeIds = await walk(async (id) => {
        const result = await initiatives.list(org, {
          ...after(id),
          view: 'system:all',
        })
        expect(result.error).toBeNull()
        return result.data!
      })
      expect([...initiativeIds].sort()).toEqual([
        'ini_views_0',
        'ini_views_1',
        'ini_views_2',
      ])

      const rollups = await projects.list(org, {
        view: 'system:all',
        filter: where(
          { field: 'blocked', operator: 'is', value: false },
          { field: 'activeRun', operator: 'is', value: false },
          { field: 'overdue', operator: 'is', value: false },
          { field: 'member', operator: 'has-none', value: ['nobody'] }
        ),
      })
      expect(rollups.error).toBeNull()
      // The two Projects whose target date has passed are left out.
      expect(rollups.data!.totalCount).toBe(total - 2)

      const recent = await projects.list(org, {
        view: 'system:all',
        filter: where({
          field: 'updatedWithinDays',
          operator: 'equals',
          value: 7,
        }),
      })
      expect(recent.data!.totalCount).toBe(0)

      const unlabelled = await initiatives.list(org, {
        view: 'system:all',
        filter: where({ field: 'label', operator: 'is-empty' }),
      })
      expect(unlabelled.data!.totalCount).toBe(3)
    })
  }
)
