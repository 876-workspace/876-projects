import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

import { createApp } from '../../../application.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { issueDelegationToken } from '../delivery.delegation-service.js'

vi.mock('../../../platform/team-identity.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../../platform/team-identity.js')
  >()),
  resolveTeamFlags: async () => new Set(),
}))

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'Runs across an organization',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const app = createApp()
    const at = BigInt(Math.floor(Date.now() / 1000))
    const own = { tenant: `prjten_${suffix}`, org: `org_${suffix}` }
    const other = { tenant: `prjten_b_${suffix}`, org: `org_b_${suffix}` }
    const one = `prj_1_${suffix}`
    const two = `prj_2_${suffix}`
    const id = (name: string) => `imprun_${name}_${suffix}`
    let orchestrator: string
    let implementer: string

    beforeAll(async () => {
      for (const tenant of [own, other])
        await prisma.tenant.create({
          data: {
            id: tenant.tenant,
            organizationId: tenant.org,
            createdAt: at,
            updatedAt: at,
          },
        })
      for (const [projectId, tenantId, key] of [
        [one, own.tenant, 'ONE'],
        [two, own.tenant, 'TWO'],
        [`prj_b_${suffix}`, other.tenant, 'ONE'],
      ] as const)
        await prisma.project.create({
          data: {
            id: projectId,
            tenantId,
            key,
            slug: projectId,
            name: key,
            createdAt: at,
            updatedAt: at,
          },
        })
      const issue = async (
        name: string,
        tenantId: string,
        projectId: string,
        number: number,
        identifier: string,
        status: string
      ) =>
        createIssueFixture({
          data: {
            id: `iss_${name}_${suffix}`,
            tenantId,
            projectId,
            number,
            identifier,
            title: `Title ${identifier}`,
            status,
            createdAt: at,
            updatedAt: at,
          },
        })
      await issue('done', own.tenant, one, 1, 'ONE-1', 'done')
      await issue('open', own.tenant, one, 2, 'ONE-2', 'in-progress')
      await issue('two', own.tenant, two, 1, 'TWO-1', 'done')
      await issue('far', other.tenant, `prj_b_${suffix}`, 1, 'ONE-1', 'done')
      await prisma.goal.create({
        data: {
          id: `goal_${suffix}`,
          tenantId: own.tenant,
          projectId: one,
          key: 'filters',
          name: 'Filters',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.issue.update({
        where: { id: `iss_open_${suffix}` },
        data: { goalId: `goal_${suffix}` },
      })
      await prisma.plan.create({
        data: {
          id: `plan_${suffix}`,
          tenantId: own.tenant,
          projectId: one,
          key: 'the-plan',
          title: 'Plan',
          kind: 'implementation',
          createdAt: at,
          updatedAt: at,
        },
      })
      // `b` and `d` changed in the same second; `b` sorts first by id.
      for (const [name, issueName, projectId, number, status, updatedAt] of [
        ['a', 'done', one, 1, 'implementing', 100n],
        ['b', 'open', one, 1, 'completed', 200n],
        ['c', 'two', two, 1, 'verifying', 300n],
        ['d', 'open', one, 2, 'blocked', 200n],
      ] as const)
        await prisma.run.create({
          data: {
            id: id(name),
            tenantId: own.tenant,
            projectId,
            issueId: `iss_${issueName}_${suffix}`,
            number,
            title: `Run ${name}`,
            status,
            targets: [],
            createdByUserId: name === 'b' ? 'user_maker' : null,
            planId: name === 'b' ? `plan_${suffix}` : null,
            createdAt: 1n,
            updatedAt,
          },
        })
      await prisma.run.create({
        data: {
          id: id('far'),
          tenantId: other.tenant,
          projectId: `prj_b_${suffix}`,
          issueId: `iss_far_${suffix}`,
          number: 1,
          title: 'Elsewhere',
          status: 'implementing',
          targets: [],
          createdAt: 1n,
          updatedAt: 400n,
        },
      })
      for (const [name, role, status] of [
        ['lead', 'orchestrator', 'running'],
        ['builder', 'implementer', 'running'],
        ['gone', 'implementer', 'completed'],
      ] as const)
        await prisma.execution.create({
          data: {
            id: `agex_${name}_${suffix}`,
            tenantId: own.tenant,
            runId: id('a'),
            role,
            status,
            parentExecutionId: name === 'lead' ? null : `agex_lead_${suffix}`,
            startedAt: at,
            createdAt: at,
            updatedAt: at,
          },
        })
      const token = async (name: string) => {
        const issued = await issueDelegationToken(
          own.org,
          `agex_${name}_${suffix}`,
          {}
        )
        if (issued.error) throw new Error(issued.error.message)
        return issued.data.token
      }
      orchestrator = await token('lead')
      implementer = await token('builder')
    })

    afterAll(async () => {
      for (const tenant of [own, other])
        await prisma.tenant.delete({ where: { id: tenant.tenant } })
      await disconnectDb()
    })

    const list = (
      query: Record<string, string>,
      token = 'scoped-test-token',
      organizationId = own.org
    ) =>
      request(app)
        .get(`/v1/organizations/${organizationId}/delivery/runs`)
        .query(query)
        .set(
          token.startsWith('pjdt_')
            ? { authorization: `Bearer ${token}` }
            : { 'x-876-service-token': token }
        )
    const names = (body: { data: { data: { id: string }[] } }) =>
      body.data.data.map((row) => row.id.split('_')[1])

    it.each<[Record<string, string>, string[]]>([
      [{}, ['c', 'b', 'd', 'a']],
      [{ status: 'open' }, ['c', 'd', 'a']],
      [{ status: 'blocked,completed' }, ['b', 'd']],
      [{ status: 'open', issueStatus: 'completed' }, ['c', 'a']],
      [{ project: 'two' }, ['c']],
      [{ issue: 'ONE-2' }, ['b', 'd']],
      [{ goal: 'filters' }, ['b', 'd']],
      [{ plan: 'the-plan' }, ['b']],
      [{ createdBy: 'user_maker' }, ['b']],
      [{ updatedBefore: '200' }, ['a']],
      [{ updatedSince: '200' }, ['c', 'b', 'd']],
    ])('filters by %o', async (query, expected) => {
      const result = await list(query)

      expect(result.status).toBe(200)
      expect(names(result.body)).toEqual(expected)
    })

    it('returns a row with its Issue, project and open sessions', async () => {
      const result = await list({ issue: 'ONE-1' })

      expect(result.body.data.data).toEqual([
        {
          id: id('a'),
          title: 'Run a',
          status: 'implementing',
          issueKey: 'ONE-1',
          issueTitle: 'Title ONE-1',
          issueStatus: 'done',
          projectKey: 'ONE',
          planId: null,
          updatedAt: 100,
          openSessions: 2,
        },
      ])
    })

    it('returns each Run once when a page ends between equal times', async () => {
      const first = await list({ limit: '2' })
      const second = await list({
        limit: '2',
        startingAfter: first.body.data.next_cursor,
      })

      expect(first.body.data.has_more).toBe(true)
      expect(second.body.data.has_more).toBe(false)
      expect([...names(first.body), ...names(second.body)]).toEqual([
        'c',
        'b',
        'd',
        'a',
      ])
    })

    it('shows another organization only its own Runs', async () => {
      const result = await list({}, 'scoped-test-token', other.org)

      expect(names(result.body)).toEqual(['far'])
      expect(
        (await list({ plan: 'the-plan' }, 'scoped-test-token', other.org))
          .status
      ).toBe(404)
      expect((await list({}, orchestrator, other.org)).status).toBe(403)
    })

    it('shows a delegated orchestrator only the Runs of its project', async () => {
      const result = await list({}, orchestrator)

      expect(result.status).toBe(200)
      expect(names(result.body)).toEqual(['b', 'd', 'a'])
      for (const [query, code] of [
        [{ project: 'TWO' }, 'projects/project-not-found'],
        [{ issue: 'TWO-1' }, 'projects/issue-not-found'],
      ] as const) {
        const refused = await list(query, orchestrator)
        expect(refused.status).toBe(404)
        expect(refused.body.error.code).toBe(code)
      }
    })

    it('refuses a delegated implementer', async () => {
      expect((await list({}, implementer)).status).toBe(403)
    })
  }
)
