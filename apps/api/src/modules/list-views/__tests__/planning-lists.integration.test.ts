import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LIST_VIEW_PATHS } from '@876/projects/list-views'
import { encodeFilterParam } from '@876/projects/views'

import { prisma } from '../../../db/index.js'
import { filter, listHarness } from './list-harness.js'

const ORG = 'org_planning_lists'
const OTHER_ORG = 'org_planning_lists_other'
const TENANT = 'ten_planning_lists'
const OTHER_TENANT = 'ten_planning_lists_other'
const DAY = 86_400
const NOW = Math.floor(Date.now() / 1000)
const at = { createdAt: NOW, updatedAt: NOW }

// Task lists are a tab of one Project.
const { people, get, rows, checkViews, signIn } = listHarness(
  'planning_lists',
  (list): Record<string, string> =>
    list === 'projects.task-lists' ? { project: 'prj_pl_open' } : {}
)
const LISTS = [
  'projects.projects',
  'projects.goals',
  'projects.initiatives',
  'projects.cycles',
  'projects.labels',
  'projects.teams',
  'projects.task-lists',
  'projects.updates',
] as const

describe.skipIf(process.env.PROJECTS_PROJECT_DB_TESTS !== '1')(
  'planning lists on views (PostgreSQL)',
  () => {
    async function clean() {
      const where = { tenantId: { in: [TENANT, OTHER_TENANT] } }
      await prisma.teamAuditEvent.deleteMany({ where })
      await prisma.cycle.deleteMany({ where })
      // Updates name their subject without a foreign key, so they stay behind.
      await prisma.statusUpdate.deleteMany({ where })
      await prisma.tenant.deleteMany({
        where: { id: { in: [TENANT, OTHER_TENANT] } },
      })
    }

    const project = (id: string, data: Record<string, unknown> = {}) =>
      prisma.project.create({
        data: {
          id: `prj_pl_${id}`,
          tenantId: TENANT,
          name: `Project ${id}`,
          key: `P${id.toUpperCase()}`,
          slug: id,
          status: 'active',
          ...at,
          ...data,
        },
      })

    beforeEach(signIn)

    beforeAll(async () => {
      await clean()
      await prisma.tenant.createMany({
        data: [
          { id: TENANT, organizationId: ORG, ...at },
          { id: OTHER_TENANT, organizationId: OTHER_ORG, ...at },
        ],
      })
      await project('open', { targetDate: NOW - DAY })
      await project('planned', { status: 'planned' })
      await project('paused', { status: 'paused' })
      await project('archived', { archivedAt: NOW })
      await project('secret', { visibility: 'private' })
      await project('foreign', { tenantId: OTHER_TENANT })

      for (const [id, access, status] of [
        ['eng', 'open', 'active'],
        ['old', 'open', 'retired'],
        ['hidden', 'private', 'active'],
      ] as const)
        await prisma.team.create({
          data: {
            id: `tem_pl_${id}`,
            tenantId: TENANT,
            name: `Team ${id}`,
            key: id.toUpperCase(),
            slug: id,
            accessMode: access,
            status,
            ...at,
          },
        })
      await prisma.projectTeam.create({
        data: {
          id: 'prt_pl_eng',
          tenantId: TENANT,
          projectId: 'prj_pl_open',
          teamId: 'tem_pl_eng',
          role: 'lead',
          createdAt: NOW,
        },
      })

      for (const [id, projectId, status] of [
        ['open', 'open', 'open'],
        ['done', 'open', 'completed'],
        ['secret', 'secret', 'open'],
      ] as const)
        await prisma.goal.create({
          data: {
            id: `gol_pl_${id}`,
            tenantId: TENANT,
            projectId: `prj_pl_${projectId}`,
            key: id.toUpperCase(),
            name: `Goal ${id}`,
            status,
            ...at,
          },
        })

      for (const [index, [id, data]] of (
        [
          ['past', { startsAt: NOW - 30 * DAY, endsAt: NOW - 16 * DAY }],
          ['now', { startsAt: NOW - DAY, endsAt: NOW + 13 * DAY }],
          ['next', { startsAt: NOW + 14 * DAY, endsAt: NOW + 28 * DAY }],
          [
            'team',
            {
              startsAt: NOW - DAY,
              endsAt: NOW + 13 * DAY,
              projectId: null,
              teamId: 'tem_pl_eng',
            },
          ],
          [
            'secret',
            {
              startsAt: NOW - DAY,
              endsAt: NOW + 13 * DAY,
              projectId: 'prj_pl_secret',
            },
          ],
        ] as Array<[string, { startsAt: number; endsAt: number }]>
      ).entries())
        await prisma.cycle.create({
          data: {
            id: `cyc_pl_${id}`,
            tenantId: TENANT,
            projectId: 'prj_pl_open',
            number: index + 1,
            name: `Cycle ${id}`,
            ...at,
            ...data,
          },
        })

      // Thirty initiatives, twenty-six of them active.
      await prisma.initiative.createMany({
        data: Array.from({ length: 30 }, (_, index) => ({
          id: `ini_pl_${String(index).padStart(2, '0')}`,
          tenantId: TENANT,
          name: `Initiative ${index}`,
          slug: `initiative-${index}`,
          status: index < 26 ? 'active' : 'planned',
          ownerUserId: index === 0 ? people.member.userId : null,
          ...at,
        })),
      })

      await prisma.label.createMany({
        data: [
          { id: 'lbl_pl_group', name: 'Area', isGroup: true },
          { id: 'lbl_pl_old', name: 'Old', archivedAt: NOW },
        ].map((label) => ({ tenantId: TENANT, ...at, ...label })),
      })
      await prisma.label.create({
        data: {
          id: 'lbl_pl_api',
          tenantId: TENANT,
          name: 'API',
          parentId: 'lbl_pl_group',
          ...at,
        },
      })

      for (const [id, projectId] of [
        ['open', 'open'],
        ['planned', 'planned'],
      ] as const)
        await prisma.taskList.create({
          data: {
            id: `tsl_pl_${id}`,
            tenantId: TENANT,
            projectId: `prj_pl_${projectId}`,
            name: `List ${id}`,
            ...at,
          },
        })

      for (const [id, subject, publishedAt] of [
        ['published', 'open', NOW],
        ['draft', 'open', null],
        ['secret', 'secret', NOW],
      ] as const)
        await prisma.statusUpdate.create({
          data: {
            id: `upd_pl_${id}`,
            tenantId: TENANT,
            subjectType: 'project',
            subjectId: `prj_pl_${subject}`,
            health: 'on-track',
            body: `Update ${id}`,
            authorUserId: people.admin.userId,
            publishedAt,
            ...at,
          },
        })
    })

    afterAll(async () => {
      await clean()
    })

    it.each(LISTS)(
      '%s runs every standard view, its counts and fields',
      async (list) => void (await checkViews(list))
    )

    it.each(LISTS)('%s belongs to its organization', async (list) => {
      const response = await get('stranger', LIST_VIEW_PATHS[list], {
        view: 'system:all',
      })
      expect(response.status).toBe(403)
    })

    it('shows archived Projects only where a view asks for them', async () => {
      expect((await rows('projects.projects')).ids.sort()).toEqual([
        'prj_pl_open',
        'prj_pl_paused',
        'prj_pl_planned',
        'prj_pl_secret',
      ])
      expect(
        (await rows('projects.projects', { view: 'system:archived' })).ids
      ).toEqual(['prj_pl_archived'])
      const overdue = await rows('projects.projects', {
        filter: filter({ field: 'overdue', operator: 'is', value: true }),
      })
      expect(overdue.ids).toEqual(['prj_pl_open'])
    })

    it('names Teams and Projects in the rows', async () => {
      const page = await rows('projects.projects', {
        filter: filter({
          field: 'team',
          operator: 'has-any',
          value: ['tem_pl_eng'],
        }),
      })
      expect(page.ids).toEqual(['prj_pl_open'])
      expect(JSON.stringify(page.items)).toContain('Team eng')
      expect(JSON.stringify((await rows('projects.goals')).items)).toContain(
        'Project open'
      )
    })

    it('works out which cycles are running, coming and finished', async () => {
      const running = await rows('projects.cycles', { view: 'system:active' })
      expect(running.ids.sort()).toEqual([
        'cyc_pl_now',
        'cyc_pl_secret',
        'cyc_pl_team',
      ])
      expect(
        (await rows('projects.cycles', { view: 'system:upcoming' })).ids
      ).toEqual(['cyc_pl_next'])
      expect(
        (await rows('projects.cycles', { view: 'system:completed' })).ids
      ).toEqual(['cyc_pl_past'])
      expect(
        (await rows('projects.cycles', { team: 'tem_pl_eng' })).ids
      ).toEqual(['cyc_pl_team'])
    })

    it('keeps private records from people who may not read them', async () => {
      for (const list of [
        'projects.projects',
        'projects.goals',
        'projects.cycles',
        'projects.updates',
      ] as const) {
        const page = await rows(list, { limit: '100' }, 'member')
        expect(JSON.stringify(page.items), list).not.toContain('secret')
        expect(page.ids.length, list).toBeGreaterThan(0)
      }
      // Asking for the record by name brings nothing back either.
      const asked = await rows(
        'projects.goals',
        {
          filter: filter({
            field: 'project',
            operator: 'has-any',
            value: ['prj_pl_secret'],
          }),
        },
        'member'
      )
      expect(asked.ids).toEqual([])
      const scoped = await get('member', 'task-lists', {
        view: 'system:all',
        project: 'prj_pl_secret',
      })
      expect(scoped.status).toBe(404)
      const teams = await rows('projects.teams', {}, 'member')
      expect(teams.ids).not.toContain('tem_pl_hidden')
    })

    it('cannot leave the Project of a task list with a filter', async () => {
      const page = await rows('projects.task-lists', {
        filter: encodeFilterParam({
          logic: 'or',
          conditions: [
            { field: 'archived', operator: 'is', value: false },
            { field: 'archived', operator: 'is', value: true },
          ],
        }),
      })
      expect(page.ids).toEqual(['tsl_pl_open'])
      const unscoped = await get('admin', 'task-lists', { view: 'system:all' })
      expect(unscoped.status).toBe(404)
    })

    it('shows draft updates only to people who can write updates', async () => {
      const drafts = { view: 'system:drafts' }
      expect((await rows('projects.updates', drafts)).ids).toEqual([
        'upd_pl_draft',
      ])
      expect((await rows('projects.updates', drafts, 'member')).ids).toEqual([])
      expect((await rows('projects.updates', {}, 'member')).ids).toEqual([
        'upd_pl_published',
      ])
    })

    it('lists labels in their groups and leaves out archived ones', async () => {
      const page = await rows('projects.labels')
      expect(page.ids.sort()).toEqual(['lbl_pl_api', 'lbl_pl_group'])
    })

    it('fills a page of matches and pages through the rest', async () => {
      const first = await rows('projects.initiatives', {
        view: 'system:active',
      })
      expect(first.ids).toHaveLength(25)
      expect(first.hasMore).toBe(true)
      const second = await rows('projects.initiatives', {
        view: 'system:active',
        starting_after: first.ids.at(-1)!,
      })
      expect(second.ids).toHaveLength(1)
      expect(second.hasMore).toBe(false)
      expect(new Set([...first.ids, ...second.ids]).size).toBe(26)
      const back = await rows('projects.initiatives', {
        view: 'system:active',
        ending_before: second.ids[0]!,
      })
      expect(back.ids).toEqual(first.ids)
      expect(
        (
          await rows(
            'projects.initiatives',
            {
              filter: filter({
                field: 'owner',
                operator: 'has-any',
                value: 'current-user',
              }),
            },
            'member'
          )
        ).ids
      ).toEqual(['ini_pl_00'])
    })

    it('reads a page of Projects with the same number of queries whatever its size', async () => {
      let queries = 0
      prisma.$on('query', () => queries++)
      const count = async (limit: string) => {
        queries = 0
        await rows('projects.projects', { limit })
        return queries
      }
      await count('4')
      const one = await count('1')
      expect(one).toBeGreaterThan(0)
      expect(await count('4')).toBeLessThanOrEqual(one)
    })
  }
)
