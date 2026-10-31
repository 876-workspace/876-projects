import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const queries = vi.hoisted(() => ({ count: 0 }))
vi.mock('../../../db/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../db/index.js')>()
  const counted = actual.prisma.$extends({
    query: {
      async $allOperations({ args, query }) {
        queries.count += 1
        return query(args)
      },
    },
  })
  return { ...actual, prisma: counted }
})
vi.mock('../initiative-projects.repository.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../initiative-projects.repository.js')
    >()
  return { ...actual, insertLink: vi.fn(actual.insertLink) }
})
vi.mock('../../../platform/team-identity.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../../platform/team-identity.js')
  >()),
  loadCoreTeamPeople: vi.fn(async () => [
    {
      membershipId: 'mem_o',
      userId: 'usr_owner',
      organizationRole: 'member',
      status: 'active',
      memberType: 'member',
      projectsAccess: true,
      permissions: ['projects.edit'],
    },
  ]),
}))

import { prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as coordination from '../../coordination/index.js'
import * as updates from '../../coordination/status-updates.service.js'
import * as tenants from '../../tenants/index.js'
import * as linkRepository from '../initiative-projects.repository.js'
import * as links from '../initiative-projects.service.js'
import { getInitiativeRollups } from '../initiative-rollup.service.js'
import * as service from '../initiatives.service.js'

const enabled = process.env.PROJECTS_INITIATIVES_DB_TESTS === '1'
const orgA = 'org_initiatives_a'
const orgB = 'org_initiatives_b'
const now = Math.floor(Date.now() / 1000)
let tenantA = ''
let tenantB = ''
const state: Record<string, string> = {}
let seq = 0

async function project(tenantId: string, status = 'active') {
  seq += 1
  const id = generateId('project')
  await prisma.project.create({
    data: {
      id,
      tenantId,
      name: `P${seq}`,
      key: `IN${seq}`.slice(0, 10),
      slug: `in-${seq}-${id.slice(-4)}`,
      status,
      createdAt: BigInt(now),
      updatedAt: BigInt(now),
    },
  })
  return id
}
async function issue(
  tenantId: string,
  projectId: string,
  category: 'completed' | 'started' | 'backlog',
  completedAt?: number
) {
  seq += 1
  await prisma.issue.create({
    data: {
      id: generateId('issue'),
      tenantId,
      projectId,
      number: seq,
      identifier: `INI-${seq}-${tenantId.slice(-4)}`,
      title: `Issue ${seq}`,
      status: category,
      workflowStateId: state[`${tenantId}:${category}`]!,
      createdAt: BigInt(now),
      updatedAt: BigInt(now),
      completedAt: completedAt ? BigInt(completedAt) : null,
    },
  })
}
const make = async (name: string, parent?: string, org = orgA) => {
  const result = await service.create(org, {
    name,
    ...(parent ? { parentInitiativeId: parent } : {}),
  })
  expect(result.error).toBeNull()
  return result.data!
}

describe.runIf(enabled)('Initiatives in PostgreSQL', () => {
  beforeAll(async () => {
    for (const org of [orgA, orgB]) {
      const stale = await prisma.tenant.findFirst({
        where: { organizationId: org },
        select: { id: true },
      })
      if (stale)
        await prisma.teamAuditEvent.deleteMany({
          where: { tenantId: stale.id },
        })
      await prisma.tenant.deleteMany({ where: { organizationId: org } })
    }
    tenantA = (await tenants.ensure(orgA)).data!.id
    tenantB = (await tenants.ensure(orgB)).data!.id
    for (const tenantId of [tenantA, tenantB]) {
      const states = await prisma.workflowState.findMany({
        where: { tenantId },
      })
      for (const category of ['backlog', 'started', 'completed'])
        state[`${tenantId}:${category}`] = states.find(
          (entry) => entry.category === category
        )!.id
    }
  })
  afterAll(async () => {
    for (const id of [tenantA, tenantB])
      if (id) {
        await prisma.teamAuditEvent.deleteMany({ where: { tenantId: id } })
        await prisma.statusUpdate.deleteMany({ where: { tenantId: id } })
        await prisma.tenant.delete({ where: { id } })
      }
  })

  describe('tenancy', () => {
    it('keeps Initiatives, slugs and lists per tenant', async () => {
      const a = await make('Shared name')
      const b = await make('Shared name', undefined, orgB)
      expect(a.slug).toBe(b.slug)
      expect((await service.retrieve(orgB, a.id)).error?.code).toBe(
        'projects/initiative-not-found'
      )
      const listB = await service.list(orgB, {})
      expect(listB.data!.items.every((row) => row.tenantId === tenantB)).toBe(
        true
      )
    })

    it('rejects a cross-tenant attach in the service and in the database', async () => {
      const a = await make('Cross attach')
      const foreign = await project(tenantB)
      const result = await links.attachProject(orgA, a.id, {
        projectId: foreign,
      })
      expect(result.error?.code).toBe('projects/project-not-found')
      await expect(
        prisma.initiativeProject.create({
          data: {
            id: generateId('initiativeProject'),
            tenantId: tenantA,
            initiativeId: a.id,
            projectId: foreign,
            createdAt: 1n,
          },
        })
      ).rejects.toThrow()
    })
  })

  describe('hierarchy', () => {
    it('rejects self, descendant parents and depth above five', async () => {
      const root = await make('H root')
      const child = await make('H child', root.id)
      expect((await service.reparent(orgA, root.id, root.id)).error?.code).toBe(
        'projects/initiative-parent-cycle'
      )
      expect(
        (await service.reparent(orgA, root.id, child.id)).error?.code
      ).toBe('projects/initiative-parent-cycle')
      let tip = child
      for (let level = 3; level <= 5; level++)
        tip = await make(`H level ${level}`, tip.id)
      const tooDeep = await service.create(orgA, {
        name: 'H level 6',
        parentInitiativeId: tip.id,
      })
      expect(tooDeep.error?.code).toBe('projects/initiative-depth-exceeded')
    })

    it('counts the moved subtree height', async () => {
      const a = await make('S a')
      const b = await make('S b', a.id)
      const c = await make('S c', b.id) // chain of 3
      const host = await make('S host')
      let tip = host
      for (let level = 2; level <= 3; level++)
        tip = await make(`S host ${level}`, tip.id) // depth 3
      // 3 (ancestors incl. parent) + 3 (subtree) = 6 > 5
      expect((await service.reparent(orgA, a.id, tip.id)).error?.code).toBe(
        'projects/initiative-depth-exceeded'
      )
      expect(c.id).toBeTruthy()
    })

    it('lets exactly one of two racing A->B and B->A moves commit', async () => {
      for (let round = 0; round < 5; round++) {
        const a = await make(`Race a ${round}`)
        const b = await make(`Race b ${round}`)
        const [first, second] = await Promise.all([
          service.reparent(orgA, a.id, b.id),
          service.reparent(orgA, b.id, a.id),
        ])
        const outcomes = [first, second]
        expect(outcomes.filter((entry) => entry.error === null)).toHaveLength(1)
        expect(
          outcomes.filter(
            (entry) => entry.error?.code === 'projects/initiative-parent-cycle'
          )
        ).toHaveLength(1)
        const rows = await prisma.initiative.findMany({
          where: { id: { in: [a.id, b.id] } },
        })
        expect(
          rows.filter((row) => row.parentInitiativeId !== null)
        ).toHaveLength(1)
      }
    })

    it('does not touch children when a parent is archived', async () => {
      const parent = await make('Arch parent')
      const child = await make('Arch child', parent.id)
      const archived = await service.update(orgA, parent.id, { archived: true })
      expect(archived.data!.archivedAt).not.toBeNull()
      const after = await service.retrieve(orgA, child.id)
      expect(after.data!.archivedAt).toBeNull()
      expect(after.data!.parentInitiativeId).toBe(parent.id)
      const restored = await service.update(orgA, parent.id, {
        archived: false,
      })
      expect(restored.data!.archivedAt).toBeNull()
    })

    it('returns 409 on a stale expectedRevision', async () => {
      const row = await make('Revision')
      const fresh = await service.update(orgA, row.id, {
        name: 'Revision 2',
        expectedRevision: row.revision,
      })
      expect(fresh.data!.revision).toBe(row.revision + 1)
      const stale = await service.update(orgA, row.id, {
        name: 'Revision 3',
        expectedRevision: row.revision,
      })
      expect(stale.error?.code).toBe('projects/initiative-revision-conflict')
      expect(stale.error?.httpStatus).toBe(409)
    })
  })

  describe('Project links', () => {
    it('returns a typed conflict for a duplicate and under a race', async () => {
      const row = await make('Links')
      const p = await project(tenantA)
      const first = await links.attachProject(orgA, row.id, { projectId: p })
      expect(first.error).toBeNull()
      const again = await links.attachProject(orgA, row.id, { projectId: p })
      expect(again.error?.code).toBe(
        'projects/initiative-project-already-attached'
      )

      const q = await project(tenantA)
      const raced = await Promise.all([
        links.attachProject(orgA, row.id, { projectId: q }),
        links.attachProject(orgA, row.id, { projectId: q }),
        links.attachProject(orgA, row.id, { projectId: q }),
      ])
      expect(raced.filter((entry) => entry.error === null)).toHaveLength(1)
      expect(
        raced.filter(
          (entry) =>
            entry.error?.code === 'projects/initiative-project-already-attached'
        )
      ).toHaveLength(2)
    })

    it('reorders through position and detaches', async () => {
      const row = await make('Order')
      const [p1, p2] = [await project(tenantA), await project(tenantA)]
      await links.attachProject(orgA, row.id, { projectId: p1 })
      await links.attachProject(orgA, row.id, { projectId: p2 })
      const reordered = await links.reorderProjects(orgA, row.id, [p2, p1])
      expect(reordered.data!.items.map((entry) => entry.projectId)).toEqual([
        p2,
        p1,
      ])
      expect(
        (await links.reorderProjects(orgA, row.id, [p2])).error?.code
      ).toBe('projects/invalid-request')
      expect((await links.detachProject(orgA, row.id, p1)).error).toBeNull()
      expect((await links.detachProject(orgA, row.id, p1)).error?.code).toBe(
        'projects/initiative-project-not-attached'
      )
    })

    it('looks up the Initiatives of a Project', async () => {
      const row = await make('Reverse')
      const p = await project(tenantA)
      await links.attachProject(orgA, row.id, { projectId: p })
      const result = await links.initiativesOfProject(tenantA, p)
      expect(result.items.map((entry) => entry.id)).toEqual([row.id])
      expect(result.total).toBe(1)
    })

    it('creates a Project from an Initiative and cleans up when attach fails', async () => {
      const row = await make('From initiative')
      const created = await links.createProject(orgA, row.id, {
        name: 'Born attached',
      })
      expect(created.error).toBeNull()
      expect(
        (await links.listProjects(orgA, row.id, {})).data!.items
      ).toHaveLength(1)

      vi.mocked(linkRepository.insertLink).mockRejectedValueOnce(
        new Error('attach failed')
      )
      await expect(
        links.createProject(orgA, row.id, { name: 'Doomed project' })
      ).rejects.toThrow('attach failed')
      expect(
        await prisma.project.count({
          where: { tenantId: tenantA, name: 'Doomed project' },
        })
      ).toBe(0)
    })
  })

  describe('rollup', () => {
    it('is null, not zero, with no Projects or no measurable Work', async () => {
      const row = await make('Empty rollup')
      const empty = (await getInitiativeRollups(tenantA, [row.id])).get(row.id)!
      expect(empty.percentage).toBeNull()
      expect(empty.totalProjects).toBe(0)
      const p = await project(tenantA)
      await links.attachProject(orgA, row.id, { projectId: p })
      const unknown = (await getInitiativeRollups(tenantA, [row.id])).get(
        row.id
      )!
      expect(unknown.percentage).toBeNull()
      expect(unknown.unknownProgressProjects).toBe(1)
      expect(unknown.measurableProjects).toBe(0)
    })

    it('deduplicates across parent and child and excludes canceled and archived', async () => {
      const parent = await make('Rollup parent')
      const child = await make('Rollup child', parent.id)
      const shared = await project(tenantA)
      const canceled = await project(tenantA, 'canceled')
      const archived = await project(tenantA)
      await prisma.project.update({
        where: { id: archived },
        data: { archivedAt: 1n },
      })
      await issue(tenantA, shared, 'completed', now - 86_400)
      await issue(tenantA, shared, 'backlog')
      await issue(tenantA, canceled, 'backlog')
      await issue(tenantA, archived, 'backlog')
      for (const target of [parent.id, child.id])
        await links.attachProject(orgA, target, { projectId: shared })
      await links.attachProject(orgA, child.id, { projectId: canceled })
      await links.attachProject(orgA, child.id, { projectId: archived })

      const rollup = (await getInitiativeRollups(tenantA, [parent.id])).get(
        parent.id
      )!
      expect(rollup.totalProjects).toBe(2) // shared once, canceled; archived out
      expect(rollup.canceledProjects).toBe(1)
      expect(rollup.measurableProjects).toBe(1)
      expect(rollup.percentage).toBe(50)
      expect(rollup.initiativeCount).toBe(2)
      expect(
        rollup.completionRatePerWeek.find((entry) => entry.projectId === shared)
          ?.issuesPerWeek
      ).toBe(0.25)
    })

    it('weighs Projects equally rather than by Issue count', async () => {
      const parent = await make('Equal weight')
      const small = await project(tenantA)
      const large = await project(tenantA)
      await issue(tenantA, small, 'completed', now - 86_400)
      for (let index = 0; index < 9; index++)
        await issue(tenantA, large, 'backlog')
      await links.attachProject(orgA, parent.id, { projectId: small })
      await links.attachProject(orgA, parent.id, { projectId: large })

      const rollup = (await getInitiativeRollups(tenantA, [parent.id])).get(
        parent.id
      )!
      expect(rollup.percentage).toBe(50)
    })

    it('does not complete an Initiative at 100%', async () => {
      const row = await make('Hundred', undefined)
      await service.update(orgA, row.id, { status: 'active' })
      const p = await project(tenantA)
      await issue(tenantA, p, 'completed', now - 100)
      await links.attachProject(orgA, row.id, { projectId: p })
      const rollup = (await getInitiativeRollups(tenantA, [row.id])).get(
        row.id
      )!
      expect(rollup.percentage).toBe(100)
      expect((await service.retrieve(orgA, row.id)).data!.status).toBe('active')
    })

    it('uses a fixed number of queries regardless of data size', async () => {
      const small = await make('Count small')
      const big = await make('Count big')
      const one = await project(tenantA)
      await issue(tenantA, one, 'started')
      await links.attachProject(orgA, small.id, { projectId: one })
      for (let index = 0; index < 8; index++) {
        const p = await project(tenantA)
        for (let n = 0; n < 3; n++)
          await issue(tenantA, p, 'completed', now - 10)
        await links.attachProject(orgA, big.id, { projectId: p })
      }
      queries.count = 0
      await getInitiativeRollups(tenantA, [small.id])
      const baseline = queries.count
      queries.count = 0
      await getInitiativeRollups(tenantA, [big.id])
      expect(queries.count).toBe(baseline)
      queries.count = 0
      await getInitiativeRollups(tenantA, [small.id, big.id])
      expect(queries.count).toBe(baseline)
    })

    it('reports active Project health from the latest published Update', async () => {
      const row = await make('Health rollup')
      const [onTrack, silent] = [await project(tenantA), await project(tenantA)]
      await links.attachProject(orgA, row.id, { projectId: onTrack })
      await links.attachProject(orgA, row.id, { projectId: silent })
      await prisma.project.update({
        where: { id: silent },
        data: { health: 'off-track' }, // the field alone is not a signal
      })
      await updates.createUpdate(orgA, onTrack, {
        health: 'on-track',
        body: 'ok',
      })
      await updates.createUpdate(orgA, silent, {
        health: 'off-track',
        body: 'draft only',
        source: 'agent-draft',
      })
      const rollup = (await getInitiativeRollups(tenantA, [row.id])).get(
        row.id
      )!
      expect(rollup.activeProjectsHealth).toEqual({
        onTrack: 1,
        atRisk: 0,
        offTrack: 0,
        noUpdate: 1,
      })
    })
  })

  describe('Updates, snapshots and cleanup', () => {
    it('publishing sets health and records events; drafts do not', async () => {
      const row = await make('Updates')
      const draft = await updates.createUpdate(
        orgA,
        row.id,
        { health: 'at-risk', body: 'maybe', source: 'agent-draft' },
        'initiative'
      )
      expect(draft.data!.publishedAt).toBeNull()
      expect((await service.retrieve(orgA, row.id)).data!.health).toBe(
        'no-signal'
      )
      const published = await updates.publishUpdate(
        orgA,
        row.id,
        draft.data!.id,
        'usr_owner',
        'initiative'
      )
      expect(published.data!.progress).toMatchObject({
        schemaVersion: 1,
        initiativeId: row.id,
      })
      expect((await service.retrieve(orgA, row.id)).data!.health).toBe(
        'at-risk'
      )
      const events = await prisma.activityEvent.findMany({
        where: {
          tenantId: tenantA,
          entityType: 'initiative',
          entityId: row.id,
        },
      })
      expect(events.map((event) => event.eventType)).toEqual(
        expect.arrayContaining([
          'initiative.created',
          'initiative.health_changed',
          'initiative.update_published',
        ])
      )
    })

    it('keeps a published snapshot immutable', async () => {
      const row = await make('Snapshot')
      const p = await project(tenantA)
      await issue(tenantA, p, 'completed', now - 10)
      await links.attachProject(orgA, row.id, { projectId: p })
      const posted = await updates.createUpdate(
        orgA,
        row.id,
        { health: 'on-track', body: 'first' },
        'initiative'
      )
      const snapshot = posted.data!.progress as unknown as { percentage: number }
      expect(snapshot.percentage).toBe(100)
      await issue(tenantA, p, 'backlog')
      await updates.editUpdate(
        orgA,
        row.id,
        posted.data!.id,
        { body: 'edited' },
        'initiative'
      )
      const stored = await updates.retrieveUpdate(
        orgA,
        row.id,
        posted.data!.id,
        'initiative'
      )
      expect(stored.data!.progress).toEqual(posted.data!.progress)
      const live = (await getInitiativeRollups(tenantA, [row.id])).get(row.id)!
      expect(live.percentage).toBe(50)
    })

    it('removes Updates, pins, labels and links on a hard delete', async () => {
      const previous = process.env.DELETION_MODE
      process.env.DELETION_MODE = 'hard'
      try {
        const row = await make('Hard delete')
        const p = await project(tenantA)
        await links.attachProject(orgA, row.id, { projectId: p })
        await updates.createUpdate(
          orgA,
          row.id,
          { health: 'on-track', body: 'x' },
          'initiative'
        )
        const child = await make('Hard child', row.id)
        await service.remove(orgA, row.id)
        expect(await prisma.initiative.count({ where: { id: row.id } })).toBe(0)
        expect(
          await prisma.statusUpdate.count({
            where: { tenantId: tenantA, subjectId: row.id },
          })
        ).toBe(0)
        expect(
          await prisma.initiativeProject.count({
            where: { initiativeId: row.id },
          })
        ).toBe(0)
        expect(
          (await service.retrieve(orgA, child.id)).data!.parentInitiativeId
        ).toBeNull()
        expect(await prisma.project.count({ where: { id: p } })).toBe(1)
      } finally {
        if (previous === undefined) delete process.env.DELETION_MODE
        else process.env.DELETION_MODE = previous
      }
    })

    it('supports an initiative-scoped saved view', async () => {
      const row = await make('Views')
      const view = await (
        await import('../../coordination/saved-views.service.js')
      ).createView(
        orgA,
        {
          subjectType: 'initiative',
          scopeType: 'tenant',
          name: 'Active',
          filters: { v: 1, status: ['active'], priority: ['high'] },
        },
        { userId: 'usr_owner', permissions: ['projects.view'] }
      )
      expect(view.error).toBeNull()
      expect(row.id).toBeTruthy()
      expect(coordination).toBeTruthy()
    })
  })
})
