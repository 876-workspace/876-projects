import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../http/error-handler.js'

vi.mock('./project-access.js', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return {
    requireProjectAccess: () => pass,
    requireProjectAccessByMethod: pass,
    resolveProjectActor: async () => ({ kind: 'service' }),
    getAccessibleProjectScope: async () => ({ unrestricted: true }),
  }
})

// The route checks that the entity belongs to the Project before it lists.
vi.mock('../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'tenant_1' }),
}))
vi.mock('../projects/index.js', () => ({
  resolveProject: async (_tenantId: string, ref: string) => ({ id: ref }),
}))
vi.mock('../../db/index.js', () => ({
  prisma: {
    softwareEntity: {
      findFirst: async ({
        where,
      }: {
        where: { OR: Array<{ id?: string }> }
      }) => ({ id: where.OR[0]!.id }),
    },
  },
}))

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
