import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import * as tenants from '../../tenants/index.js'
import * as service from '../issues.service.js'

const org = 'org_issue_filter_integration_test'
const actor = { type: 'agent' as const, id: 'filter-test' }
let tenantId: string

async function create(
  title: string,
  extra: Omit<Parameters<typeof service.create>[1], 'title'>
) {
  const result = await service.create(org, { ...extra, title }, { actor })
  expect(result.error).toBeNull()
  return result.data!
}

describe.runIf(process.env.PROJECTS_ISSUES_DB_TESTS === '1')(
  'Issue filters in PostgreSQL',
  () => {
    beforeAll(async () => {
      await prisma.tenant.deleteMany({ where: { organizationId: org } })
      const result = await tenants.ensure(org, { onboarding: true })
      expect(result.error).toBeNull()
      tenantId = result.data!.id
    })
    afterAll(async () => {
      if (tenantId) await prisma.tenant.delete({ where: { id: tenantId } })
    })

    it('runs (priority = urgent OR due < 7 days) AND status != done in SQL', async () => {
      const now = Math.floor(Date.now() / 1000)
      const withinSevenDays = now + 3 * 24 * 60 * 60
      const later = now + 30 * 24 * 60 * 60

      const urgent = await create('Urgent future', {
        priority: 'urgent',
        dueDate: later,
      })
      const dueSoon = await create('Due soon', {
        priority: 'low',
        dueDate: withinSevenDays,
      })
      const urgentDone = await create('Urgent but done', {
        priority: 'urgent',
        status: 'done',
        dueDate: later,
      })
      const neither = await create('Neither', {
        priority: 'low',
        dueDate: later,
      })

      const result = await service.list(org, {
        filter: JSON.stringify({
          v: 1,
          root: {
            kind: 'group',
            op: 'and',
            children: [
              {
                kind: 'group',
                op: 'or',
                children: [
                  {
                    kind: 'condition',
                    field: 'priority',
                    operator: 'is',
                    value: 'urgent',
                  },
                  {
                    kind: 'condition',
                    field: 'dueDate',
                    operator: 'before',
                    value: now + 7 * 24 * 60 * 60,
                  },
                ],
              },
              {
                kind: 'condition',
                field: 'status',
                operator: 'isNot',
                value: 'done',
              },
            ],
          },
        }),
        limit: 100,
      })

      expect(result.error).toBeNull()
      const ids = result.data!.items.map((issue) => issue.id)
      expect(ids).toEqual(expect.arrayContaining([urgent.id, dueSoon.id]))
      expect(ids).not.toContain(urgentDone.id)
      expect(ids).not.toContain(neither.id)
      expect(result.data!.totalCount).toBe(2)
    })

    it('filters blocked issues with the same rule as the read projection', async () => {
      const blocker = await create('Open blocker', { priority: 'high' })
      const blocked = await create('Waiting on blocker', { priority: 'high' })
      const links = await import('../issue-links.service.js')
      const created = await links.createDependency(
        org,
        blocked.identifier,
        {
          predecessorIssueId: blocker.id,
          successorIssueId: blocked.id,
          type: 'finish-to-start',
        },
        actor
      )
      expect(created.error).toBeNull()

      const result = await service.list(org, {
        filter: JSON.stringify({
          v: 1,
          root: {
            kind: 'group',
            op: 'and',
            children: [
              {
                kind: 'condition',
                field: 'blocked',
                operator: 'is',
                value: true,
              },
            ],
          },
        }),
        limit: 100,
      })
      expect(result.error).toBeNull()
      expect(result.data!.items.map((issue) => issue.id)).toContain(blocked.id)
      expect(result.data!.items.map((issue) => issue.id)).not.toContain(
        blocker.id
      )
    })
  }
)
