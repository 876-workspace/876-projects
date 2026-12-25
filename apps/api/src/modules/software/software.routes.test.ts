import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../http/error-handler.js'
import { completeProjectAccessPrisma } from '../../test/project-access-prisma.js'

const prisma = vi.hoisted(() => ({
  project: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  softwareEntity: { findFirst: vi.fn() },
}))

vi.mock('../../db/index.js', () => ({ prisma }))

vi.mock('./project-access.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./project-access.js')>()
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return {
    ...actual,
    requireProjectAccess: () => pass,
    requireProjectAccessByMethod: pass,
  }
})

vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../delivery/delivery.decision-references.js', () => ({
  listForTarget: vi.fn(),
}))

import { listForTarget } from '../delivery/delivery.decision-references.js'
import { createSoftwareRouter } from './software.routes.js'

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use(
    '/v1/organizations/:organizationId/projects/:projectId/software-entities',
    createSoftwareRouter()
  )
  instance.use(errorHandler)
  return instance
}

beforeEach(() => {
  vi.clearAllMocks()
  completeProjectAccessPrisma(prisma)
  prisma.project.findUnique.mockResolvedValue({
    id: 'proj_1',
    tenantId: 'ten_test',
    key: 'PROJ_1',
    visibility: 'organization',
  })
  prisma.project.findFirst.mockResolvedValue({
    id: 'proj_1',
    tenantId: 'ten_test',
    key: 'PROJ_1',
    visibility: 'organization',
  })
  prisma.project.findMany.mockResolvedValue([])
  prisma.softwareEntity.findFirst.mockImplementation(
    async (args?: {
      where?: { OR?: Array<{ id?: string; key?: string }> }
    }) => {
      const id =
        args?.where?.OR?.find((clause) => clause.id)?.id ??
        args?.where?.OR?.find((clause) => clause.key)?.key ??
        'entity_1'
      return { id }
    }
  )
})

describe('software entity decisions route (Phase 10b)', () => {
  it('returns direct decision references for a software entity', async () => {
    const applied = [
      {
        reference: {
          id: 'ref_1',
          tenantId: 'tenant_1',
          decisionId: 'dec_1',
          targetType: 'software-entity',
          targetId: 'entity_1',
          targetBlockId: '',
          relation: 'governs',
          pinnedRevision: null,
          provenance: 'native',
          createdByUserId: null,
          createdByExecutionId: null,
          createdAt: 1000,
        },
        decision: {
          id: 'dec_1',
          displayId: 'D03',
          planKey: 'P01',
          title: 'Dec Title',
          status: 'accepted',
          updatedAt: 1000,
        },
      },
    ]
    vi.mocked(listForTarget).mockResolvedValueOnce({
      data: applied as never,
      error: null,
    })

    const response = await request(app()).get(
      '/v1/organizations/org_1/projects/proj_1/software-entities/entity_1/decisions'
    )

    expect(response.status).toBe(200)
    expect(listForTarget).toHaveBeenCalledWith('org_1', {
      targetType: 'software-entity',
      targetId: 'entity_1',
    })
    expect(response.body.data).toEqual(applied)
    expect(response.body.error).toBeNull()
  })

  it('matches alternative route aliases for entity decisions', async () => {
    vi.mocked(listForTarget).mockResolvedValueOnce({
      data: [],
      error: null,
    })

    const directApp = express()
    directApp.use(express.json())
    directApp.use(createSoftwareRouter())
    directApp.use(errorHandler)

    const response = await request(directApp).get(
      '/software/entities/entity_2/decisions?organizationId=org_2'
    )

    expect(response.status).toBe(200)
    expect(listForTarget).toHaveBeenCalledWith('org_2', {
      targetType: 'software-entity',
      targetId: 'entity_2',
    })
  })
})
