import request from 'supertest'
import type { Express } from 'express'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { SERVICE_TOKEN_HEADER } from '@876/projects/shared/core/service-auth/claims'
import { LIST_ROW_SCHEMAS } from '@876/projects/contracts'
import { LIST_VIEW_PATHS } from '@876/projects/list-views'
import {
  encodeFilterParam,
  RESOURCE_VIEWS,
  type ViewCondition,
} from '@876/projects/views'

import { createApp } from '../../../application.js'
import { prisma } from '../../../db/index.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'

const ORG = 'org_planning_lists'
const OTHER_ORG = 'org_planning_lists_other'
const TENANT = 'ten_planning_lists'
const OTHER_TENANT = 'ten_planning_lists_other'
const DAY = 86_400
const NOW = Math.floor(Date.now() / 1000)
const at = { createdAt: NOW, updatedAt: NOW }

type Person = { userId: string; org: string; role: string; edit: boolean }
const PEOPLE: Record<string, Person> = {
  admin: { userId: 'usr_pl_admin', org: ORG, role: 'admin', edit: true },
  member: { userId: 'usr_pl_member', org: ORG, role: 'member', edit: false },
  stranger: {
    userId: 'usr_pl_other',
    org: OTHER_ORG,
    role: 'admin',
    edit: true,
  },
}

const permissionsOf = ({ edit }: Person) => [
  'projects.view',
  'issues.view',
  'labels.view',
  ...(edit ? ['projects.edit'] : []),
]

type ListKey = keyof typeof LIST_ROW_SCHEMAS
const LISTS = Object.keys(LIST_ROW_SCHEMAS) as ListKey[]

const filter = (...conditions: ViewCondition[]) =>
  encodeFilterParam({ logic: 'and', conditions })

describe.skipIf(process.env.PROJECTS_PROJECT_DB_TESTS !== '1')(
  'planning lists on views (PostgreSQL)',
  () => {
    let app: Express

    const get = (
      who: keyof typeof PEOPLE,
      path: string,
      query: Record<string, string> = {},
      org = ORG
    ) =>
      request(app)
        .get(`/v1/organizations/${org}/${path}`)
        .query(query)
        .set({
          [SERVICE_TOKEN_HEADER]: 'service',
          'x-actor-session-token': who,
          'x-actor-membership-id': `mem_${PEOPLE[who]!.userId}`,
          'x-actor-permissions': permissionsOf(PEOPLE[who]!).join(','),
        })

    /** The rows of a list, read as the SDK reads them. */
    async function rows<Key extends ListKey>(
      list: Key,
      query: Record<string, string> = {},
      who: keyof typeof PEOPLE = 'admin'
    ) {
      const response = await get(who, LIST_VIEW_PATHS[list], {
        view: 'system:all',
        ...(list === 'projects.task-lists' ? { project: 'prj_pl_open' } : {}),
        ...query,
      })
      expect(response.status, JSON.stringify(response.body)).toBe(200)
      const page = response.body.data as { data: unknown[]; has_more: boolean }
      return {
        ids: (page.data as Array<{ id: string }>).map((row) => row.id),
        items: page.data.map((row) => LIST_ROW_SCHEMAS[list].parse(row)),
        hasMore: page.has_more,
      }
    }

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

    // The shared test setup puts the real providers back after each test.
    beforeEach(() => {
      setServiceAuthenticatorForTests(
        createFakeServiceAuthenticator({
          service: fakePrincipal({ scopes: ['projects.platform.manage'] }),
        })
      )
      setProvidersForTest({
        identity: {
          ...providers.identity,
          verifySessionToken: async (token) => {
            const person = PEOPLE[token]
            return person
              ? {
                  userId: person.userId,
                  organizationId: person.org,
                  realm: 'enterprise',
                }
              : null
          },
          resolveSessionAccess: async ({ userId, organizationId }) => {
            const person = Object.values(PEOPLE).find(
              (entry) => entry.userId === userId && entry.org === organizationId
            )
            if (!person) return { status: 'denied' as const }
            return {
              status: 'ok' as const,
              access: {
                userId,
                organizationId,
                appId: 'app_projects',
                modules: ['projects', 'issues', 'goals', 'cycles'],
                permissions: permissionsOf(person),
                membershipId: `mem_${userId}`,
                organizationRole: person.role,
                memberType: 'member',
              },
            }
          },
          loadCoreTeamPeople: async (organizationId) =>
            Object.values(PEOPLE)
              .filter((person) => person.org === organizationId)
              .map((person) => ({
                membershipId: `mem_${person.userId}`,
                userId: person.userId,
                organizationRole: person.role,
                status: 'active' as const,
                memberType: 'member' as const,
                projectsAccess: true,
                permissions: permissionsOf(person),
              })),
        },
        entitlements: {
          resolveModules: async (_org, verified) => [...(verified ?? [])],
          resolveTeamEntitlements: async () => null,
        },
        flags: {
          resolveTeamFlags: async () => new Set(['projects_teams_schema']),
          evaluateTeamFlags: async () => new Set(),
        },
      })
    })

    beforeAll(async () => {
      app = createApp()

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
          ownerUserId: index === 0 ? PEOPLE.member!.userId : null,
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
            authorUserId: PEOPLE.admin!.userId,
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
      async (list) => {
        const { systemViews } = RESOURCE_VIEWS[list]!
        for (const view of systemViews)
          await rows(list, { view: `system:${view.id}` })
        const scope: Record<string, string> =
          list === 'projects.task-lists' ? { project: 'prj_pl_open' } : {}
        const counts = await get('admin', `${LIST_VIEW_PATHS[list]}/counts`, {
          ...scope,
          views: systemViews.map((view) => view.id).join(','),
        })
        expect(counts.status, JSON.stringify(counts.body)).toBe(200)
        for (const { view, count } of counts.body.data.data as Array<{
          view: string
          count: number
        }>) {
          const page = await rows(list, { view, limit: '100' })
          expect(page.ids, `${list} ${view}`).toHaveLength(count)
        }
        const fields = await get(
          'admin',
          `${LIST_VIEW_PATHS[list]}/view-fields`,
          scope
        )
        expect(fields.status, JSON.stringify(fields.body)).toBe(200)
      }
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
