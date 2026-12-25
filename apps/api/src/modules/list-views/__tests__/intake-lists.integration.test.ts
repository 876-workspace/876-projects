import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LIST_VIEW_PATHS, listViewPath } from '@876/projects/list-views'
import {
  encodeFilterParam,
  moduleFieldId,
  type ViewCondition,
} from '@876/projects/views'

import { prisma } from '../../../db/index.js'
import { filter, listHarness } from './list-harness.js'

const ORG = 'org_intake_lists'
const TENANT = 'ten_intake_lists'
const NOW = Math.floor(Date.now() / 1000)
const at = { createdAt: NOW, updatedAt: NOW }
const base = { tenantId: TENANT, ...at }

const LISTS = [
  'projects.time-entries',
  'projects.timesheets',
  'projects.triage',
  'projects.captures',
  'projects.notifications',
] as const

const { people, get, post, rows, checkViews, signIn } = listHarness(
  'intake_lists',
  () => ({})
)
const ME = people.member.userId
const ADMIN = people.admin.userId

const has = (field: string, ...value: string[]) =>
  filter({ field, operator: 'has-any', value })

const MODULE = 'projects.module.assets'
const RECORDS = listViewPath(MODULE)
const ID = { tag: moduleFieldId('constructor'), cost: moduleFieldId('cost') }

describe.skipIf(process.env.PROJECTS_PROJECT_DB_TESTS !== '1')(
  'time, intake and module lists on views (PostgreSQL)',
  () => {
    async function clean() {
      const where = { tenantId: TENANT }
      await prisma.projectsListView.deleteMany({ where })
      await prisma.timeEntry.deleteMany({ where })
      await prisma.timesheet.deleteMany({ where })
      await prisma.notification.deleteMany({ where })
      await prisma.capture.deleteMany({ where })
      await prisma.issue.deleteMany({ where })
      await prisma.workflowState.deleteMany({ where })
      await prisma.customModule.deleteMany({ where })
      await prisma.tenant.deleteMany({ where: { id: TENANT } })
    }

    async function seedWork() {
      await prisma.tenant.create({
        data: { id: TENANT, organizationId: ORG, ...at },
      })
      await prisma.project.createMany({
        data: ['open', 'secret'].map((id) => ({
          id: `prj_il_${id}`,
          name: `Project ${id}`,
          key: `I${id.toUpperCase()}`,
          slug: id,
          status: 'active',
          visibility: id === 'secret' ? 'private' : 'organization',
          ...base,
        })),
      })
      await prisma.timesheet.createMany({
        data: [
          { id: 'ts_mixed', status: 'submitted', submittedAt: NOW },
          { id: 'ts_secret', status: 'approved', submittedAt: NOW - 1 },
        ].map((row) => ({
          userId: ADMIN,
          periodStart: NOW - 700_000,
          periodEnd: NOW,
          ...base,
          ...row,
        })),
      })
      await prisma.timeEntry.createMany({
        data: [
          { id: 'te_mine', userId: ME, billable: true, durationMinutes: 30 },
          { id: 'te_open', durationMinutes: 45, timesheetId: 'ts_mixed' },
          {
            id: 'te_secret',
            durationMinutes: 600,
            projectId: 'prj_il_secret',
            timesheetId: 'ts_mixed',
          },
          {
            id: 'te_secret_2',
            durationMinutes: 60,
            projectId: 'prj_il_secret',
            timesheetId: 'ts_secret',
          },
          { id: 'te_gone', durationMinutes: 999, deletedAt: NOW },
        ].map((row, index) => ({
          userId: ADMIN,
          projectId: 'prj_il_open',
          startedAt: NOW - index * 100,
          endedAt: NOW,
          ...base,
          ...row,
        })),
      })
    }

    async function seedIntake() {
      await prisma.team.createMany({
        data: ['on', 'off', 'private'].map((id) => ({
          id: `team_il_${id}`,
          name: `Team ${id}`,
          key: `T${id.toUpperCase()}`,
          slug: `team-${id}`,
          triageEnabled: id !== 'off',
          accessMode: id === 'private' ? 'private' : 'open',
          ...base,
        })),
      })
      await prisma.workflowState.createMany({
        data: ['on', 'off', 'private'].flatMap((id) =>
          ['triage', 'unstarted'].map((category) => ({
            id: `wfs_il_${id}_${category}`,
            teamId: `team_il_${id}`,
            key: category,
            name: category,
            category,
            color: 'gray',
            position: 0,
            ...base,
          }))
        ),
      })
      const issues = [
        ['waiting', 'on', 'triage'],
        ['snoozed', 'on', 'triage'],
        ['woken', 'on', 'triage'],
        ['started', 'on', 'unstarted'],
        ['other', 'off', 'triage'],
        ['private', 'private', 'triage'],
        ['secret', 'on', 'triage'],
      ] as const
      for (const [index, [id, team, category]] of issues.entries())
        await prisma.issue.create({
          data: {
            id: `iss_il_${id}`,
            identifier: `T${team.toUpperCase()}-${index + 1}`,
            number: index + 1,
            title: `Issue ${id}`,
            status: category,
            priority: 'none',
            typeKey: 'task',
            teamId: `team_il_${team}`,
            projectId: id === 'secret' ? 'prj_il_secret' : null,
            workflowStateId: `wfs_il_${team}_${category}`,
            ...base,
            triage: {
              create: {
                teamId: `team_il_${team}`,
                source: 'api',
                enteredAt: NOW + index,
                ...(id === 'snoozed' ? { snoozedUntil: NOW + 5000 } : {}),
                ...(id === 'woken' ? { snoozedUntil: NOW - 5000 } : {}),
              },
            },
          },
        })
      await prisma.capture.createMany({
        data: [
          { id: 'cap_shared' },
          { id: 'cap_open', projectId: 'prj_il_open' },
          { id: 'cap_secret', projectId: 'prj_il_secret' },
          {
            id: 'cap_done',
            status: 'promoted',
            promotedIssueId: 'iss_il_secret',
          },
        ].map((row, index) => ({
          title: `Idea ${row.id}`,
          status: 'inbox',
          createdBy: ADMIN,
          ...base,
          createdAt: NOW - index,
          ...row,
        })),
      })
      await prisma.notification.createMany({
        data: [
          { id: 'ntf_new', subjectType: 'project', subjectId: 'prj_il_open' },
          { id: 'ntf_read', readAt: NOW },
          {
            id: 'ntf_secret',
            subjectType: 'project',
            subjectId: 'prj_il_secret',
          },
          { id: 'ntf_admin', userId: ADMIN },
          // Neither is in the Inbox: one is done, one is still snoozed.
          { id: 'ntf_done', archivedAt: NOW },
          { id: 'ntf_snoozed', snoozedUntil: NOW + 4_000_000_000 },
        ].map((row, index) => ({
          tenantId: TENANT,
          userId: ME,
          kind: 'mention',
          title: `Note ${row.id}`,
          createdAt: NOW - index,
          ...row,
        })),
      })
    }

    async function seedModule() {
      const moduleId = 'cmod_assets'
      await prisma.customModule.create({
        data: {
          id: moduleId,
          scope: 'org',
          key: 'assets',
          singularName: 'Asset',
          pluralName: 'Assets',
          restrictedToRoleKeys: ['keeper'],
          ...base,
        },
      })
      await prisma.customModuleStatus.createMany({
        data: ['new', 'in-use'].map((key, position) => ({
          id: `cms_${key}`,
          moduleId,
          key,
          label: key,
          category: 'open',
          position,
          ...base,
        })),
      })
      const fields = {
        // A key that names something on every JavaScript object.
        constructor: 'select',
        cost: 'number',
        sold: 'boolean',
        note: 'text',
      }
      await prisma.customModuleField.createMany({
        data: Object.entries(fields).map(([key, fieldType], position) => ({
          id: `cmf_${key}`,
          moduleId,
          key,
          label: key,
          fieldType,
          ...(fieldType === 'select'
            ? { options: [{ key: '__proto__', label: 'Odd' }] }
            : {}),
          position,
          ...base,
        })),
      })
      await prisma.customModuleRecord.createMany({
        data: ['a', 'b', 'c', 'secret'].map((id, index) => ({
          id: `cmr_${id}`,
          moduleId,
          title: `Asset ${id}`,
          statusKey: id === 'b' ? 'in-use' : 'new',
          projectId: id === 'secret' ? 'prj_il_secret' : null,
          ...base,
          createdAt: NOW - index,
        })),
      })
      await prisma.customModuleRecordValue.createMany({
        data: (
          [
            ['a', 'constructor', { selectKey: '__proto__' }],
            ['a', 'cost', { integerValue: 10 }],
            ['a', 'sold', { booleanValue: true }],
            ['a', 'note', { stringValue: "100% 'quoted' _x" }],
            ['b', 'cost', { integerValue: 20 }],
            ['b', 'sold', { booleanValue: false }],
            ['secret', 'cost', { integerValue: 10 }],
          ] as const
        ).map(([record, key, value]) => ({
          id: `cmv_${record}_${key}`,
          recordId: `cmr_${record}`,
          fieldId: `cmf_${key}`,
          selectKeys: [],
          ...base,
          ...value,
        })),
      })
    }

    /** The records of the module, as someone with the role it asks for. */
    async function records(
      conditions: ViewCondition[],
      who: 'admin' | 'member' = 'admin'
    ) {
      const response = await get(
        who,
        RECORDS,
        {
          view: 'system:all',
          ...(conditions.length
            ? { filter: encodeFilterParam({ logic: 'and', conditions }) }
            : {}),
        },
        ['keeper']
      )
      expect(response.status, JSON.stringify(response.body)).toBe(200)
      return (response.body.data.data as Array<{ id: string }>).map((row) =>
        row.id.replace('cmr_', '')
      )
    }

    beforeEach(() => signIn())
    beforeAll(async () => {
      await clean()
      await seedWork()
      await seedIntake()
      await seedModule()
    })
    afterAll(clean)

    it.each(LISTS)('runs every standard view of %s', async (list) => {
      await checkViews(list)
    })

    it('answers another organization with nothing', async () => {
      for (const path of [
        ...LISTS.map((list) => LIST_VIEW_PATHS[list]),
        RECORDS,
      ]) {
        const response = await get('stranger', path, { view: 'system:all' })
        expect(response.body.data?.data ?? [], path).toEqual([])
      }
    })

    it('adds up the time of the whole view, not of one page', async () => {
      const totals = async (who: 'admin' | 'member', query = {}) => {
        const response = await get(who, 'time-entries', {
          view: 'system:all',
          limit: '1',
          ...query,
        })
        return response.body.data.totals
      }
      expect(await totals('admin')).toEqual({
        entryCount: 4,
        totalMinutes: 735,
        billableMinutes: 30,
        nonBillableMinutes: 705,
      })
      expect(await totals('member')).toMatchObject({
        entryCount: 2,
        totalMinutes: 75,
      })
      expect(await totals('member', { view: 'system:mine' })).toMatchObject({
        entryCount: 1,
        totalMinutes: 30,
      })
    })

    it('leaves the time of a private project out of a timesheet', async () => {
      const all = await rows('projects.timesheets')
      expect(all.ids).toEqual(['ts_mixed', 'ts_secret'])
      expect(all.items[0]!.totals.totalMinutes).toBe(645)
      const seen = await rows('projects.timesheets', {}, 'member')
      expect(seen.ids).toEqual(['ts_mixed'])
      expect(seen.items[0]!.totals.totalMinutes).toBe(45)
    })

    it('joins the inboxes of the teams a person can see', async () => {
      const all = await rows('projects.triage')
      expect(all.ids).toEqual([
        'iss_il_waiting',
        'iss_il_woken',
        'iss_il_private',
        'iss_il_secret',
      ])
      const seen = await rows('projects.triage', {}, 'member')
      expect(seen.ids).toEqual(['iss_il_waiting', 'iss_il_woken'])
      expect(seen.items[0]!.team).toMatchObject({ key: 'TON' })

      const byTeam = { filter: has('team', 'team_il_private') }
      expect((await rows('projects.triage', byTeam)).ids).toEqual([
        'iss_il_private',
      ])
      expect((await rows('projects.triage', byTeam, 'member')).ids).toEqual([])
      const fields = await get('member', 'triage/view-fields')
      expect(
        fields.body.data.data.find((f: { id: string }) => f.id === 'team')
          .options
      ).toEqual([{ value: 'team_il_on', label: 'Team on' }])
    })

    it('hides ideas and notifications about a private project', async () => {
      const ideas = await rows('projects.captures', {}, 'member')
      expect(ideas.ids).toEqual(['cap_shared', 'cap_open', 'cap_done'])
      expect(ideas.items[2]!.promotedIssue).toBeNull()

      const notes = await rows('projects.notifications', {}, 'member')
      expect(notes.ids).toEqual(['ntf_new', 'ntf_read'])
      const counts = await get('member', 'notifications/counts', {
        views: 'system:unread',
      })
      expect(counts.body.data.data).toEqual([
        { view: 'system:unread', count: 1 },
      ])
      expect((await rows('projects.notifications')).ids).toEqual(['ntf_admin'])
    })

    it('filters a module by its own fields, whatever they are called', async () => {
      const cost = ID.cost
      const sold = moduleFieldId('sold')
      const note = moduleFieldId('note')
      const cases: Array<[ViewCondition, string[]]> = [
        [{ field: ID.tag, operator: 'is-any-of', value: ['__proto__'] }, ['a']],
        [
          { field: ID.tag, operator: 'is-none-of', value: ['__proto__'] },
          ['b', 'c', 'secret'],
        ],
        [{ field: cost, operator: 'equals', value: 10 }, ['a', 'secret']],
        // No whole number is 10.5, and none is this large.
        [{ field: cost, operator: 'equals', value: 10.5 }, []],
        [{ field: cost, operator: 'greater-than', value: 1e12 }, []],
        [{ field: cost, operator: 'greater-than', value: 10.5 }, ['b']],
        [
          { field: cost, operator: 'between', value: [9.5, 10.5] },
          ['a', 'secret'],
        ],
        [{ field: cost, operator: 'not-equals', value: 10 }, ['b', 'c']],
        [{ field: cost, operator: 'is-empty' }, ['c']],
        [{ field: sold, operator: 'is', value: true }, ['a']],
        [{ field: sold, operator: 'is', value: false }, ['b', 'c', 'secret']],
        [{ field: note, operator: 'contains', value: "'QUOTED'" }, ['a']],
        // A percent sign or an underscore is text, not a wildcard.
        [{ field: note, operator: 'contains', value: '1_0' }, []],
        [
          { field: note, operator: 'does-not-contain', value: '100%' },
          ['b', 'c', 'secret'],
        ],
        [{ field: 'status', operator: 'is-any-of', value: ['in-use'] }, ['b']],
      ]
      for (const [condition, expected] of cases)
        expect(await records([condition]), JSON.stringify(condition)).toEqual(
          expected
        )
      expect(await records([], 'member')).toEqual(['a', 'b', 'c'])

      const groups = await get(
        'member',
        `${RECORDS}/counts`,
        { view: 'system:all', group: ID.tag },
        ['keeper']
      )
      expect(groups.body.data.data).toEqual([
        { value: '__proto__', count: 1 },
        { value: null, count: 2 },
      ])
      const counts = await get('member', `${RECORDS}/counts`, {}, ['keeper'])
      expect(counts.body.data.data).toEqual([
        { view: 'system:all', count: 3 },
        { view: 'system:status-new', count: 2 },
        { view: 'system:status-in-use', count: 1 },
      ])
      const fields = await get('admin', `${RECORDS}/view-fields`, {}, [
        'keeper',
      ])
      expect(
        Object.fromEntries(
          fields.body.data.data.map((f: { id: string; type: string }) => [
            f.id,
            f.type,
          ])
        )
      ).toMatchObject({
        [ID.tag]: 'enum',
        [cost]: 'number',
        [sold]: 'boolean',
        [note]: 'text',
      })
    })

    it('refuses a field name that is not one of the module', async () => {
      for (const field of ['constructor', 'f_moduleId', 'tenantId', 'cost']) {
        const response = await get(
          'admin',
          RECORDS,
          {
            view: 'system:all',
            filter: filter({ field, operator: 'is-any-of', value: ['x'] }),
          },
          ['keeper']
        )
        expect(response.status, field).toBe(400)
      }
    })

    it('keeps a module and its views from people without its role', async () => {
      const definition = {
        resource: MODULE,
        name: 'Cheap',
        definition: {
          filter: {
            logic: 'and',
            conditions: [{ field: ID.cost, operator: 'less-than', value: 15 }],
          },
        },
        visibility: 'organization',
      }
      const refused = await post('admin', 'list-views', definition)
      expect(refused.status).toBe(400)
      const saved = await post('admin', 'list-views', definition, ['keeper'])
      expect(saved.status, JSON.stringify(saved.body)).toBe(201)
      const id = saved.body.data.id as string

      expect((await get('admin', RECORDS, { view: 'system:all' })).status).toBe(
        404
      )
      const hidden = await get('member', 'list-views', { resource: MODULE })
      expect(hidden.body.data.data).toEqual([])
      expect((await get('member', `list-views/${id}`)).status).toBe(404)

      const cheap = await get('member', RECORDS, { view: `saved:${id}` }, [
        'keeper',
      ])
      expect(cheap.body.data.data.map((row: { id: string }) => row.id)).toEqual(
        ['cmr_a']
      )

      // Once its field is gone the view asks for a repair and shows nothing.
      await prisma.customModuleField.delete({ where: { id: 'cmf_cost' } })
      const broken = await get('member', RECORDS, { view: `saved:${id}` }, [
        'keeper',
      ])
      expect(broken.status).toBe(400)
      expect(broken.body.error.code).toMatch(/^views\//)
      expect(broken.body.data).toBeNull()
    })
  }
)
