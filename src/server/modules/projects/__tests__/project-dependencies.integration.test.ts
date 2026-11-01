import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as tenants from '../../tenants/index.js'
import { getProjectOverview } from '../project-overview.service.js'
import * as dependenciesService from '../project-dependencies.service.js'

const orgA = 'org_proj_dep_a'
const orgB = 'org_proj_dep_b'
const now = Math.floor(Date.now() / 1000)
let tenantA = ''
let tenantB = ''
let seq = 0

async function newProject(tenantId: string, name: string) {
  seq += 1
  const id = generateId('project')
  await prisma.project.create({
    data: {
      id,
      tenantId,
      name,
      key: `DEP${seq}`.slice(0, 10),
      slug: `dep-${seq}-${id.slice(-4)}`,
      createdAt: BigInt(now),
      updatedAt: BigInt(now),
    },
  })
  return id
}

describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'Project dependencies in PostgreSQL',
  () => {
    beforeAll(async () => {
      for (const org of [orgA, orgB]) {
        const stale = await prisma.tenant.findFirst({
          where: { organizationId: org },
          select: { id: true },
        })
        if (stale) {
          await prisma.activityEvent.deleteMany({
            where: { tenantId: stale.id },
          })
          await prisma.projectDependency.deleteMany({
            where: { tenantId: stale.id },
          })
          await prisma.project.deleteMany({
            where: { tenantId: stale.id },
          })
          await prisma.tenant.deleteMany({
            where: { organizationId: org },
          })
        }
      }
      tenantA = (await tenants.ensure(orgA)).data!.id
      tenantB = (await tenants.ensure(orgB)).data!.id
    })

    afterAll(async () => {
      for (const org of [orgA, orgB]) {
        const stale = await prisma.tenant.findFirst({
          where: { organizationId: org },
          select: { id: true },
        })
        if (stale) {
          await prisma.activityEvent.deleteMany({
            where: { tenantId: stale.id },
          })
          await prisma.projectDependency.deleteMany({
            where: { tenantId: stale.id },
          })
          await prisma.project.deleteMany({
            where: { tenantId: stale.id },
          })
          await prisma.tenant.deleteMany({
            where: { organizationId: org },
          })
        }
      }
    })

    it('rejects self-link', async () => {
      const p1 = await newProject(tenantA, 'Self Link Test')
      const result = await dependenciesService.addDependency(
        orgA,
        p1,
        { blockedByProjectId: p1 },
        { type: 'user', id: 'usr_1' }
      )
      expect(result.error?.code).toBe('projects/project-dependency-self-link')
    })

    it('enforces tenant isolation: cannot link project from another tenant', async () => {
      const pA = await newProject(tenantA, 'Tenant A Project')
      const pB = await newProject(tenantB, 'Tenant B Project')

      // orgA trying to depend on project from tenantB
      const crossTenant = await dependenciesService.addDependency(
        orgA,
        pA,
        { blockedByProjectId: pB },
        { type: 'user', id: 'usr_1' }
      )
      expect(crossTenant.error?.code).toBe('projects/project-not-found')

      // orgB trying to access project from tenantA
      const wrongOrg = await dependenciesService.listDependencies(orgB, pA)
      expect(wrongOrg.error?.code).toBe('projects/project-not-found')
    })

    it('rejects duplicate dependency additions', async () => {
      const p1 = await newProject(tenantA, 'Parent Dup 1')
      const p2 = await newProject(tenantA, 'Blocker Dup 2')

      const first = await dependenciesService.addDependency(
        orgA,
        p1,
        { blockedByProjectId: p2 },
        { type: 'user', id: 'usr_1' }
      )
      expect(first.error).toBeNull()

      const second = await dependenciesService.addDependency(
        orgA,
        p1,
        { blockedByProjectId: p2 },
        { type: 'user', id: 'usr_1' }
      )
      expect(second.error?.code).toBe('projects/project-dependency-exists')
    })

    it('rejects direct and indirect cycles', async () => {
      const pA = await newProject(tenantA, 'Cycle A')
      const pB = await newProject(tenantA, 'Cycle B')
      const pC = await newProject(tenantA, 'Cycle C')

      // A is blocked by B
      const ab = await dependenciesService.addDependency(
        orgA,
        pA,
        { blockedByProjectId: pB },
        { type: 'user', id: 'usr_1' }
      )
      expect(ab.error).toBeNull()

      // Direct cycle: B is blocked by A -> should fail
      const ba = await dependenciesService.addDependency(
        orgA,
        pB,
        { blockedByProjectId: pA },
        { type: 'user', id: 'usr_1' }
      )
      expect(ba.error?.code).toBe('projects/project-dependency-cycle')

      // B is blocked by C
      const bc = await dependenciesService.addDependency(
        orgA,
        pB,
        { blockedByProjectId: pC },
        { type: 'user', id: 'usr_1' }
      )
      expect(bc.error).toBeNull()

      // Indirect cycle: C is blocked by A -> would form C -> A -> B -> C -> should fail
      const ca = await dependenciesService.addDependency(
        orgA,
        pC,
        { blockedByProjectId: pA },
        { type: 'user', id: 'usr_1' }
      )
      expect(ca.error?.code).toBe('projects/project-dependency-cycle')
    })

    async function link(tenantId: string, edges: [string, string][]) {
      await prisma.projectDependency.createMany({
        data: edges.map(([projectId, blockedByProjectId]) => ({
          id: generateId('projectDependency'),
          tenantId,
          projectId,
          blockedByProjectId,
          createdAt: BigInt(now),
        })),
      })
    }

    it('detects a cycle through a chain deeper than 100 Projects', async () => {
      const chain: string[] = []
      for (let i = 0; i < 150; i++)
        chain.push(await newProject(tenantA, `Chain ${i}`))
      await link(
        tenantA,
        chain.slice(0, -1).map((id, i): [string, string] => [id, chain[i + 1]!])
      )
      // chain[149] blocked by chain[0] would close a 150-node loop.
      const closing = await dependenciesService.addDependency(
        orgA,
        chain[149]!,
        { blockedByProjectId: chain[0]! },
        { type: 'user', id: 'usr_1' }
      )
      expect(closing.error?.code).toBe('projects/project-dependency-cycle')
    }, 120_000)

    it('terminates on a diamond ladder and still detects its cycle', async () => {
      const layers = 28
      const grid: [string, string][] = []
      for (let i = 0; i < layers; i++)
        grid.push([
          await newProject(tenantA, `Diamond ${i}a`),
          await newProject(tenantA, `Diamond ${i}b`),
        ])
      const edges: [string, string][] = []
      for (let i = 0; i < layers - 1; i++)
        for (const from of grid[i]!)
          for (const to of grid[i + 1]!) edges.push([from, to])
      await link(tenantA, edges)
      // 2^27 distinct paths from the top layer to the bottom one.
      const closing = await dependenciesService.addDependency(
        orgA,
        grid[layers - 1]![0]!,
        { blockedByProjectId: grid[0]![0]! },
        { type: 'user', id: 'usr_1' }
      )
      expect(closing.error?.code).toBe('projects/project-dependency-cycle')
    }, 30_000)

    it('lets exactly one of two concurrent racing A->B and B->A additions commit', async () => {
      for (let round = 0; round < 5; round++) {
        const a = await newProject(tenantA, `Race A ${round}`)
        const b = await newProject(tenantA, `Race B ${round}`)

        const [first, second] = await Promise.all([
          dependenciesService.addDependency(
            orgA,
            a,
            { blockedByProjectId: b },
            { type: 'user', id: 'usr_1' }
          ),
          dependenciesService.addDependency(
            orgA,
            b,
            { blockedByProjectId: a },
            { type: 'user', id: 'usr_1' }
          ),
        ])

        const outcomes = [first, second]
        expect(outcomes.filter((entry) => entry.error === null)).toHaveLength(1)
        expect(
          outcomes.filter(
            (entry) => entry.error?.code === 'projects/project-dependency-cycle'
          )
        ).toHaveLength(1)

        // Verify database has exactly 1 dependency row between A and B
        const rows = await prisma.projectDependency.findMany({
          where: {
            tenantId: tenantA,
            OR: [
              { projectId: a, blockedByProjectId: b },
              { projectId: b, blockedByProjectId: a },
            ],
          },
        })
        expect(rows).toHaveLength(1)
      }
    })

    it('emits activity events and exposes blockers in Project overview payload bounded with counts', async () => {
      const main = await newProject(tenantA, 'Main Overview Project')
      const b1 = await newProject(tenantA, 'Blocker 1')
      const b2 = await newProject(tenantA, 'Blocker 2')

      const added1 = await dependenciesService.addDependency(
        orgA,
        main,
        { blockedByProjectId: b1 },
        { type: 'user', id: 'usr_1' }
      )
      expect(added1.error).toBeNull()

      const added2 = await dependenciesService.addDependency(
        orgA,
        main,
        { blockedByProjectId: b2 },
        { type: 'user', id: 'usr_1' }
      )
      expect(added2.error).toBeNull()

      // Check activity events
      const events = await prisma.activityEvent.findMany({
        where: {
          tenantId: tenantA,
          entityType: 'project',
          entityId: main,
          eventType: 'project.dependency_added',
        },
      })
      expect(events).toHaveLength(2)

      // Check overview
      const overview = await getProjectOverview(orgA, main)
      expect(overview.error).toBeNull()
      expect(overview.data!.totals.blockers).toBe(2)
      expect(overview.data!.blockers).toHaveLength(2)
      expect(overview.data!.blockers.map((b) => b.blockedByProjectId)).toEqual(
        expect.arrayContaining([b1, b2])
      )
      expect(overview.data!.blockers[0]!.blockedBy.key).toBeTruthy()

      // Remove dependency
      const removed = await dependenciesService.removeDependency(
        orgA,
        main,
        added1.data!.id,
        { type: 'user', id: 'usr_1' }
      )
      expect(removed.error).toBeNull()

      // Verify removal event
      const removeEvents = await prisma.activityEvent.findMany({
        where: {
          tenantId: tenantA,
          entityType: 'project',
          entityId: main,
          eventType: 'project.dependency_removed',
        },
      })
      expect(removeEvents).toHaveLength(1)

      // Verify updated overview count
      const updatedOverview = await getProjectOverview(orgA, main)
      expect(updatedOverview.data!.totals.blockers).toBe(1)
      expect(updatedOverview.data!.blockers).toHaveLength(1)
      expect(updatedOverview.data!.blockers[0]!.blockedByProjectId).toBe(b2)
    })
  }
)
