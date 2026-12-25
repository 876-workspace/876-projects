import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import { filter, listHarness } from './list-harness.js'

const ORG = 'org_record_neighbours'
const TENANT = 'ten_record_neighbours'
const NOW = Math.floor(Date.now() / 1000)
const at = { createdAt: NOW, updatedAt: NOW }
const base = { tenantId: TENANT, ...at }

const { get, rows, signIn } = listHarness('record_neighbours', () => ({}))

const STEPPABLE = [
  ['projects.projects', 'projects', 'name', 'prj_nb_'],
  ['projects.goals', 'goals/all', 'name', 'gol_nb_'],
  ['projects.runs', 'delivery/runs', 'status', 'run_nb_'],
] as const

describe.skipIf(process.env.PROJECTS_PROJECT_DB_TESTS !== '1')(
  'record neighbours (PostgreSQL)',
  () => {
    async function clean() {
      const where = { tenantId: TENANT }
      await prisma.run.deleteMany({ where })
      await prisma.issue.deleteMany({ where })
      await prisma.workflowState.deleteMany({ where })
      await prisma.tenant.deleteMany({ where: { id: TENANT } })
    }

    beforeEach(signIn)

    beforeAll(async () => {
      await clean()
      await prisma.tenant.create({
        data: { id: TENANT, organizationId: ORG, ...at },
      })
      // Every record of a kind sorts the same, so only the tie-break orders it.
      // Inserted out of ID order, so insertion order cannot stand in for it.
      const ids = ['c', 'a', 'e', 'b', 'd']
      await prisma.project.createMany({
        data: [...ids, 'secret'].map((id) => ({
          id: `prj_nb_${id}`,
          name: 'Same name',
          key: `N${id.toUpperCase()}`,
          slug: id,
          status: 'active',
          visibility: id === 'secret' ? 'private' : 'organization',
          ...base,
        })),
      })
      await prisma.goal.createMany({
        data: [...ids, 'secret'].map((id) => ({
          id: `gol_nb_${id}`,
          projectId: `prj_nb_${id === 'secret' ? 'secret' : 'a'}`,
          key: id.toUpperCase(),
          name: 'Same name',
          status: 'open',
          ...base,
        })),
      })
      await prisma.workflowState.create({
        data: {
          id: 'wfs_nb',
          key: 'started',
          name: 'Started',
          category: 'started',
          color: 'gray',
          ...base,
        },
      })
      await prisma.issue.createMany({
        data: ['a', 'secret'].map((project, index) => ({
          id: `iss_nb_${project}`,
          projectId: `prj_nb_${project}`,
          number: index + 1,
          identifier: `NB-${index + 1}`,
          title: `Issue ${project}`,
          workflowStateId: 'wfs_nb',
          ...base,
        })),
      })
      await prisma.run.createMany({
        data: [...ids, 'secret'].map((id, index) => ({
          id: `run_nb_${id}`,
          issueId: `iss_nb_${id === 'secret' ? 'secret' : 'a'}`,
          projectId: `prj_nb_${id === 'secret' ? 'secret' : 'a'}`,
          number: index + 1,
          title: `Run ${id}`,
          status: 'completed',
          targets: [],
          ...base,
        })),
      })
    })

    afterAll(clean)

    const neighbours = async (
      path: string,
      anchor: string,
      query: Record<string, string>,
      who: 'admin' | 'member' = 'admin'
    ) => {
      const response = await get(who, `${path}/neighbours`, {
        ...query,
        anchor,
      })
      expect(response.status, JSON.stringify(response.body)).toBe(200)
      return response.body.data as {
        previousId: string | null
        nextId: string | null
      }
    }

    it.each(STEPPABLE)(
      'steps %s in the list order across its pages and equal values',
      async (list, path, sort) => {
        const query = { view: 'system:all', sort }
        const order: string[] = []
        for (let page = 0; page < 10; page += 1) {
          const next = await rows(list, {
            sort,
            limit: '2',
            ...(order.length ? { starting_after: order.at(-1)! } : {}),
          })
          order.push(...next.ids)
          if (!next.hasMore) break
        }
        expect(order).toHaveLength(6)
        expect(new Set(order).size).toBe(6)

        for (const [index, id] of order.entries())
          expect(await neighbours(path, id, query), id).toMatchObject({
            previousId: order[index - 1] ?? null,
            nextId: order[index + 1] ?? null,
          })
      }
    )

    it.each(STEPPABLE)(
      'gives %s no neighbours for a hidden, missing or filtered-out record',
      async (list, path, sort, prefix) => {
        const query = { view: 'system:all', sort }
        const visible = (await rows(list, query, 'member')).ids
        expect(visible).not.toContain(`${prefix}secret`)
        const none = { previousId: null, nextId: null }
        const hidden = await neighbours(
          path,
          `${prefix}secret`,
          query,
          'member'
        )
        expect(hidden).toMatchObject(none)
        expect(
          await neighbours(path, `${prefix}missing`, query, 'member')
        ).toEqual(hidden)
        // A hidden record is no neighbour of a visible one either.
        for (const id of visible) {
          const step = await neighbours(path, id, query, 'member')
          expect([step.previousId, step.nextId]).not.toContain(
            `${prefix}secret`
          )
        }
        const status = {
          'projects.projects': 'paused',
          'projects.goals': 'completed',
          'projects.runs': 'failed',
        }[list]
        expect(
          await neighbours(path, `${prefix}a`, {
            ...query,
            filter: filter({
              field: 'status',
              operator: 'is-any-of',
              value: [status],
            }),
          })
        ).toMatchObject(none)
      }
    )

    it('gives an issue its view no longer matches no neighbours', async () => {
      await prisma.issue.createMany({
        data: ['urgent_1', 'urgent_2'].map((id, index) => ({
          id: `iss_nb_${id}`,
          projectId: 'prj_nb_a',
          number: index + 10,
          identifier: `NB-${index + 10}`,
          title: `Issue ${id}`,
          priority: 'urgent',
          workflowStateId: 'wfs_nb',
          ...base,
        })),
      })
      const step = async (anchor: string) => {
        const response = await get('admin', 'issues/neighbours', {
          anchor,
          view: 'system:all',
          filter: filter({
            field: 'priority',
            operator: 'is-any-of',
            value: ['urgent'],
          }),
        })
        expect(response.status, JSON.stringify(response.body)).toBe(200)
        return response.body.data
      }
      const inView = await step('iss_nb_urgent_1')
      expect(inView.previous ?? inView.next).toMatchObject({
        id: 'iss_nb_urgent_2',
      })
      expect(await step('iss_nb_a')).toEqual({ previous: null, next: null })
    })

    it.each([
      ['projects', 'prj_nb_'],
      ['goals', 'gol_nb_'],
      ['delivery/runs', 'run_nb_'],
      ['issues', 'iss_nb_'],
    ])(
      'answers for a hidden record of %s exactly as for a missing one',
      async (path, prefix) => {
        const read = async (id: string) => {
          const response = await get('member', `${path}/${prefix}${id}`)
          return { status: response.status, error: response.body.error }
        }
        const hidden = await read('secret')
        expect(hidden.status).toBe(404)
        expect(hidden).toEqual(await read('missing'))
      }
    )
  }
)
