import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as tenants from '../../tenants/index.js'
import * as projectsService from '../projects.service.js'
import { getProjectOverview } from '../project-overview.service.js'
import * as initiativesService from '../../initiatives/initiatives.service.js'

const org = 'org_cadence_api_test'
const now = Math.floor(Date.now() / 1000)
const day = 86_400
let tenantId = ''
let seq = 0

async function project(cadence: string, createdAt: number) {
  seq += 1
  const id = generateId('project')
  await prisma.project.create({
    data: {
      id,
      tenantId,
      name: `Cadence API ${seq}`,
      key: `CAP${seq}`,
      slug: `cap-${seq}-${id.slice(-4)}`,
      updateCadence: cadence,
      createdAt: BigInt(createdAt),
      updatedAt: BigInt(createdAt),
    },
  })
  return id
}

async function initiative(cadence: string, createdAt: number) {
  seq += 1
  const id = generateId('initiative')
  await prisma.initiative.create({
    data: {
      id,
      tenantId,
      name: `Cadence API init ${seq}`,
      slug: `cap-init-${seq}-${id.slice(-4)}`,
      updateCadence: cadence,
      createdAt: BigInt(createdAt),
      updatedAt: BigInt(createdAt),
    },
  })
  return id
}

async function publish(
  subjectType: 'project' | 'initiative',
  subjectId: string,
  publishedAt: number,
  published = true
) {
  await prisma.statusUpdate.create({
    data: {
      id: generateId('statusUpdate'),
      tenantId,
      subjectType,
      subjectId,
      health: 'on-track',
      body: 'update',
      publishedAt: published ? BigInt(publishedAt) : null,
      createdAt: BigInt(publishedAt),
      updatedAt: BigInt(publishedAt),
    },
  })
}

async function clean() {
  const stale = await prisma.tenant.findFirst({
    where: { organizationId: org },
    select: { id: true },
  })
  if (!stale) return
  await prisma.statusUpdate.deleteMany({ where: { tenantId: stale.id } })
  await prisma.project.deleteMany({ where: { tenantId: stale.id } })
  await prisma.initiative.deleteMany({ where: { tenantId: stale.id } })
  await prisma.tenant.deleteMany({ where: { organizationId: org } })
}

describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'updateStale and nextUpdateDue in API responses',
  () => {
    beforeAll(async () => {
      await clean()
      tenantId = (await tenants.ensure(org)).data!.id
    })
    afterAll(clean)

    it('computes cadence state on Project retrieve, list and overview', async () => {
      const stale = await project('weekly', now - 40 * day)
      const fresh = await project('weekly', now - 40 * day)
      const draftOnly = await project('monthly', now - 10 * day)
      const off = await project('off', now - 40 * day)
      await publish('project', stale, now - 20 * day)
      await publish('project', fresh, now - 2 * day)
      await publish('project', fresh, now - 30 * day)
      await publish('project', draftOnly, now - 1 * day, false)

      const got = await projectsService.retrieve(org, stale)
      expect(got.data?.updateStale).toBe(true)
      expect(got.data?.nextUpdateDue).toBe(now - 20 * day + 7 * day)

      const list = await projectsService.list(org, { limit: 50 } as never)
      const byId = new Map(list.data!.items.map((p) => [p.id, p]))
      expect(byId.get(stale)?.updateStale).toBe(true)
      expect(byId.get(fresh)?.updateStale).toBe(false)
      expect(byId.get(fresh)?.nextUpdateDue).toBe(now - 2 * day + 7 * day)
      // A draft is not a published Update: due from creation.
      expect(byId.get(draftOnly)?.updateStale).toBe(false)
      expect(byId.get(draftOnly)?.nextUpdateDue).toBe(now - 10 * day + 30 * day)
      expect(byId.get(off)?.updateStale).toBe(false)
      expect(byId.get(off)?.nextUpdateDue).toBeNull()

      const overview = await getProjectOverview(org, fresh)
      expect(overview.data?.project.updateStale).toBe(false)
      expect(overview.data?.project.nextUpdateDue).toBe(now - 2 * day + 7 * day)
      const staleOverview = await getProjectOverview(org, stale)
      expect(staleOverview.data?.project.updateStale).toBe(true)
    })

    it('computes cadence state on Initiative retrieve and list', async () => {
      const stale = await initiative('weekly', now - 40 * day)
      const fresh = await initiative('biweekly', now - 40 * day)
      await publish('initiative', fresh, now - 3 * day)

      const got = await initiativesService.retrieve(org, stale)
      expect(got.data?.updateStale).toBe(true)

      const list = await initiativesService.list(org, { limit: 50 } as never)
      const byId = new Map(list.data!.items.map((i) => [i.id, i]))
      expect(byId.get(stale)?.updateStale).toBe(true)
      expect(byId.get(fresh)?.updateStale).toBe(false)
      expect(byId.get(fresh)?.nextUpdateDue).toBe(now - 3 * day + 14 * day)
    })
  }
)
