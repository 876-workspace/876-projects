import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import { copyListViews } from '../../list-views/copy-saved-views.js'
import * as tenants from '../../tenants/index.js'

const org = 'org_copy_list_views_integration_test'

describe.runIf(process.env.PROJECTS_ISSUES_DB_TESTS === '1')(
  'Copying saved views in PostgreSQL',
  () => {
    let tenantId: string
    const empty = { v: 1 }
    const rows = [
      ['issue', { v: 1, root: { kind: 'group', op: 'and', children: [] } }],
      ['project', empty],
      ['initiative', empty],
      ['plan', empty],
    ] as const

    // Views have no link to the tenant row, so they are removed by ID.
    const clear = async () => {
      const copied = { where: { id: { startsWith: 'view_copy_' } } }
      await prisma.savedView.deleteMany(copied)
      await prisma.projectsListView.deleteMany(copied)
      await prisma.preferenceValue.deleteMany({
        where: { organizationId: org },
      })
      await prisma.tenant.deleteMany({ where: { organizationId: org } })
    }

    beforeAll(async () => {
      await clear()
      const tenant = await tenants.ensure(org, { onboarding: true })
      tenantId = tenant.data!.id
      for (const [subjectType, filters] of rows)
        await prisma.savedView.create({
          data: {
            id: `view_copy_${subjectType}`,
            tenantId,
            subjectType,
            scopeType: 'tenant',
            name: `A ${subjectType} view`,
            filters,
            display: {},
            ownerUserId: 'user_1',
            createdAt: 1,
            updatedAt: 1,
          },
        })
      await prisma.preferenceValue.create({
        data: {
          id: 'pref_copy_list_views',
          organizationId: org,
          key: 'views.personal',
          scopeType: 'user',
          scopeId: 'user_1',
          value: {
            'projects.status': {
              defaultViewRef: 'saved:view_copy_project',
              favoriteViewRefs: [],
            },
          },
          createdAt: 1,
          updatedAt: 1,
        },
      })
    })

    afterAll(clear)

    const run = (apply: boolean) =>
      copyListViews({ apply, tenantId, organizationId: org })
    const stored = () => prisma.projectsListView.count({ where: { tenantId } })

    it('writes nothing on a dry run', async () => {
      const report = await run(false)
      expect(report.preferences).toBe(1)
      for (const [subjectType] of rows)
        expect(report.subjects[subjectType]).toMatchObject({
          found: 1,
          copy: 1,
        })
      expect(await stored()).toBe(0)
    })

    it('copies once, however often it runs, and deletes nothing', async () => {
      await run(true)
      expect(await stored()).toBe(4)

      const again = await run(true)
      expect(await stored()).toBe(4)
      expect(again.preferences).toBe(0)
      for (const [subjectType] of rows)
        expect(again.subjects[subjectType]).toMatchObject({
          copy: 0,
          alreadyThere: 1,
        })
      expect(await prisma.savedView.count({ where: { tenantId } })).toBe(4)
      const preference = await prisma.preferenceValue.findUnique({
        where: { id: 'pref_copy_list_views' },
      })
      expect(preference!.value).toMatchObject({
        'projects.status': {},
        'projects.projects': {
          defaultViewRef: 'saved:view_copy_project',
        },
      })
    })
  }
)
