import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { softwareEntityDetailSchema } from '@876/projects/contracts'
import { errorHandler } from '../../../http/error-handler.js'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import { completeProjectAccessPrisma } from '../../../test/project-access-prisma.js'

const mocks = vi.hoisted(() => {
  const visibility = new Map<string, string>()
  const memberRole = new Map<string, string>()
  return {
    visibility,
    memberRole,
    tenants: { resolveTenant: vi.fn() },
    projects: { resolveProject: vi.fn() },
    repository: {
      moduleEnabled: vi.fn(),
      getById: vi.fn(),
      getByKey: vi.fn(),
      createRelation: vi.fn(),
      removeRelation: vi.fn(),
      listRelations: vi.fn(),
      listLinks: vi.fn(),
      listBindings: vi.fn(),
      listEntityDocs: vi.fn(),
      resolveLinkTitles: vi.fn(),
    },
    prisma: {
      project: {
        findFirst: async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          tenantId: 'ten_1',
          visibility: visibility.get(where.id) ?? 'organization',
        }),
        findMany: async () =>
          [...visibility.entries()]
            .filter(([, vis]) => vis === 'private')
            .map(([id, vis]) => ({ id, tenantId: 'ten_1', visibility: vis })),
      },
      projectMember: {
        findFirst: async ({
          where,
        }: {
          where: {
            userId?: string
            projectId: string
            OR?: Array<{ userId?: string; membershipId?: string }>
          }
        }) => {
          const userId =
            where.userId ?? where.OR?.find((clause) => clause.userId)?.userId
          const role = userId
            ? memberRole.get(`${where.projectId}:${userId}`)
            : undefined
          return role ? { id: 'm', projectId: where.projectId, role } : null
        },
        findMany: async ({
          where,
        }: {
          where: {
            projectId?: string
            OR?: Array<{ userId?: string; membershipId?: string }>
          }
        }) => {
          const userId = where.OR?.find((clause) => clause.userId)?.userId
          if (!userId) return []
          const rows: Array<{ projectId: string; role: string }> = []
          for (const [key, role] of memberRole.entries()) {
            const [projectId, uid] = key.split(':')
            if (!projectId || uid !== userId) continue
            if (where.projectId && projectId !== where.projectId) continue
            rows.push({ projectId, role })
          }
          return rows
        },
      },
    },
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../project-access.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../project-access.js')>()
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return {
    ...actual,
    requireProjectAccess: () => pass,
    requireProjectAccessByMethod: pass,
  }
})

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../software.repository.js', () => mocks.repository)
vi.mock('../../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))

import { createSoftwareRouter } from '../software.routes.js'
import * as service from '../software.service.js'

function entity(id: string, projectId: string) {
  return {
    id,
    tenantId: 'ten_1',
    projectId,
    key: id,
    name: id,
    aliases: [],
    kind: 'feature',
    profile: 'product-feature',
    summary: null,
    lifecycle: 'active',
    docDepth: 'stub',
    reviewState: 'accepted',
    origin: 'manual',
    evidenceSource: 'human',
    confidence: 'high',
    verificationState: 'confirmed',
    parentEntityId: null,
    docPageId: null,
    attributes: null,
    clientVisible: false,
    revision: 1,
    archivedAt: null,
    createdAt: 1n,
    updatedAt: 1n,
  }
}

function fixture() {
  const projectA = { id: 'prj_a', key: 'INV', name: 'Invoice' }
  const projectB = { id: 'prj_b', key: 'BILL', name: 'Billing' }
  const scopedProjects = [
    { ...projectA, tenantId: 'ten_1' },
    { ...projectB, tenantId: 'ten_1' },
    {
      id: 'prj_foreign',
      key: 'FOREIGN',
      name: 'Other organization',
      tenantId: 'ten_foreign',
    },
  ]
  const entities = [
    entity('swent_a', projectA.id),
    entity('swent_b', projectB.id),
    entity('swent_local', projectA.id),
  ]
  type Relation = {
    id: string
    tenantId: string
    fromEntityId: string
    toEntityId: string
    type: string
    note: string | null
    createdAt: bigint
  }
  const stored = new Map<string, Relation>()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockImplementation(async (tenantId, ref) => {
    const project =
      scopedProjects.find(
        (row) =>
          row.tenantId === tenantId && (row.id === ref || row.key === ref)
      ) ?? null
    if (!project) return null
    return {
      ...project,
      visibility: mocks.visibility.get(project.id) ?? 'organization',
    }
  })
  mocks.repository.moduleEnabled.mockResolvedValue(true)
  mocks.repository.getById.mockImplementation(
    async (tenantId, projectId, id) =>
      entities.find(
        (row) =>
          row.tenantId === tenantId &&
          row.projectId === projectId &&
          row.id === id
      ) ?? null
  )
  mocks.repository.getByKey.mockResolvedValue(null)
  mocks.repository.createRelation.mockImplementation(async (data: Relation) => {
    stored.set(data.id, data)
    return data
  })
  mocks.repository.listRelations.mockImplementation(
    async (tenantId, entityId) =>
      [...stored.values()]
        .filter(
          (row) =>
            row.tenantId === tenantId &&
            (row.fromEntityId === entityId || row.toEntityId === entityId)
        )
        .map((row) => ({
          ...row,
          fromEntity: entities.find((entity) => entity.id === row.fromEntityId),
          toEntity: entities.find((entity) => entity.id === row.toEntityId),
        }))
  )
  mocks.repository.removeRelation.mockImplementation(
    async (tenantId, projectId, fromEntityId, id) => {
      const row = stored.get(id)
      const from = entities.find((entity) => entity.id === fromEntityId)
      if (
        !row ||
        row.tenantId !== tenantId ||
        row.fromEntityId !== fromEntityId ||
        from?.projectId !== projectId
      )
        return { count: 0 }
      stored.delete(id)
      return { count: 1 }
    }
  )
  mocks.repository.listLinks.mockResolvedValue([])
  mocks.repository.listBindings.mockResolvedValue([])
  mocks.repository.listEntityDocs.mockResolvedValue([])
  mocks.repository.resolveLinkTitles.mockResolvedValue(new Map())
  return { projectA, projectB, stored }
}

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
  vi.resetAllMocks()
  completeProjectAccessPrisma(mocks.prisma, {
    organizationForTenant: (tenantId) =>
      tenantId === 'ten_1' ? 'org_1' : null,
  })
  setProvidersForTest({
    identity: {
      ...providers.identity,
      loadCoreTeamPeople: async (organizationId: string) =>
        organizationId === 'org_1'
          ? ['usr_out', 'usr_view', 'usr_in'].map((userId) => ({
              userId,
              membershipId: `mem_${userId}`,
              organizationRole: 'member',
              memberType: 'member' as const,
              status: 'active' as const,
              projectsAccess: true,
              permissions: ['projects.view', 'docs.maintain'],
            }))
          : [],
    },
  })
})

describe('software relations across Projects', () => {
  it.each(['prj_b', 'BILL'])(
    'stores a target Project by ID or key (%s) and shows both directions',
    async (toProject) => {
      const { projectA, projectB, stored } = fixture()
      const api = app()
      const created = await request(api)
        .post(
          '/v1/organizations/org_1/projects/prj_a/software-entities/swent_a/relations'
        )
        .send({
          toEntityId: 'swent_b',
          toProject,
          type: 'depends-on',
          note: 'Shared billing',
        })
      expect(created.status).toBe(201)
      expect(stored.size).toBe(1)
      expect([...stored.values()][0]).toMatchObject({
        tenantId: 'ten_1',
        fromEntityId: 'swent_a',
        toEntityId: 'swent_b',
      })
      for (const [projectId, entityId, otherProject, relatedId] of [
        ['prj_a', 'swent_a', projectB, 'swent_b'],
        ['prj_b', 'swent_b', projectA, 'swent_a'],
      ] as const) {
        const response = await request(api).get(
          `/v1/organizations/org_1/projects/${projectId}/software-entities/${entityId}/detail`
        )
        expect(response.status).toBe(200)
        const detail = softwareEntityDetailSchema.parse(response.body.data)
        expect(detail.relations).toEqual([
          expect.objectContaining({
            otherProject,
            relatedEntity: { id: relatedId, key: relatedId, name: relatedId },
            fromEntityId: 'swent_a',
            toEntityId: 'swent_b',
          }),
        ])
      }
      expect(mocks.projects.resolveProject).toHaveBeenCalledWith(
        'ten_1',
        toProject
      )
    }
  )

  it.each(['prj_foreign', 'FOREIGN', 'MISSING'])(
    'rejects a missing or other-organization Project (%s) without storing a relation',
    async (toProject) => {
      const { stored } = fixture()
      const response = await request(app())
        .post(
          '/v1/organizations/org_1/projects/prj_a/software-entities/swent_a/relations'
        )
        .send({ toEntityId: 'swent_foreign', toProject, type: 'depends-on' })
      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('projects/project-not-found')
      expect(stored.size).toBe(0)
      expect(mocks.projects.resolveProject).toHaveBeenCalledWith(
        'ten_1',
        toProject
      )
      expect(mocks.repository.createRelation).not.toHaveBeenCalled()
    }
  )

  it('rejects an entity missing from the target Project without falling back to the source Project', async () => {
    const { stored } = fixture()
    const result = await service.relate('org_1', 'prj_a', 'swent_a', {
      toProject: 'BILL',
      toEntityId: 'swent_local',
      type: 'depends-on',
    })
    expect(result.error?.code).toBe('projects/software-entity-not-found')
    expect(result.data).toBeNull()
    expect(stored.size).toBe(0)
    expect(mocks.repository.getById).toHaveBeenCalledWith(
      'ten_1',
      'prj_b',
      'swent_local'
    )
    expect(mocks.repository.createRelation).not.toHaveBeenCalled()
  })

  it('keeps same-Project relations local when toProject is omitted', async () => {
    fixture()
    const result = await service.relate('org_1', 'prj_a', 'swent_a', {
      toEntityId: 'swent_local',
      type: 'depends-on',
    })
    expect(result.error).toBeNull()
    expect(mocks.projects.resolveProject).toHaveBeenCalledTimes(1)
    const detail = await service.detail('org_1', 'prj_a', 'swent_a')
    expect(detail.error).toBeNull()
    expect(detail.data?.relations).toEqual([
      expect.objectContaining({
        otherProject: null,
        relatedEntity: {
          id: 'swent_local',
          key: 'swent_local',
          name: 'swent_local',
        },
      }),
    ])
  })

  it('refuses a contract relation between kinds it cannot join', async () => {
    const { stored } = fixture()
    const result = await service.relate('org_1', 'prj_a', 'swent_a', {
      toEntityId: 'swent_local',
      type: 'raises',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/software-relation-kinds-invalid')
    expect(result.error?.message).toBe(
      'A raises relation cannot join a feature to a feature. It joins api-endpoint or sdk-method to error.'
    )
    expect(stored.size).toBe(0)
    expect(mocks.repository.createRelation).not.toHaveBeenCalled()
  })

  it('does not discover another Project implicitly', async () => {
    const { stored } = fixture()
    const result = await service.relate('org_1', 'prj_a', 'swent_a', {
      toEntityId: 'swent_b',
      type: 'depends-on',
    })
    expect(result.error?.code).toBe('projects/software-entity-not-found')
    expect(stored.size).toBe(0)
  })

  it('removes a cross-Project relation only through its source Project and entity', async () => {
    const { stored } = fixture()
    const created = await service.relate('org_1', 'prj_a', 'swent_a', {
      toProject: 'BILL',
      toEntityId: 'swent_b',
      type: 'depends-on',
    })
    expect(created.error).toBeNull()
    const id = created.data!.id
    const api = app()
    for (const [projectId, entityId] of [
      ['prj_b', 'swent_b'],
      ['prj_a', 'swent_local'],
      ['prj_b', 'swent_a'],
    ]) {
      const denied = await request(api).delete(
        `/v1/organizations/org_1/projects/${projectId}/software-entities/${entityId}/relations/${id}`
      )
      expect(denied.status).toBe(404)
      expect(stored.size).toBe(1)
    }
    const removed = await request(api).delete(
      `/v1/organizations/org_1/projects/prj_a/software-entities/swent_a/relations/${id}`
    )
    expect(removed.status).toBe(200)
    expect(removed.body.data).toEqual({ id })
    expect(stored.size).toBe(0)
    const incoming = await service.detail('org_1', 'prj_b', 'swent_b')
    expect(incoming.data?.relations).toEqual([])
  })

  describe('private projects stay hidden (D11)', () => {
    const outsider = {
      kind: 'person' as const,
      userId: 'usr_out',
      executionId: null,
      delegatedProjectId: null,
    }
    const viewer = { ...outsider, userId: 'usr_view' }
    const member = { ...outsider, userId: 'usr_in' }

    beforeEach(() => {
      mocks.visibility.clear()
      mocks.memberRole.clear()
      mocks.visibility.set('prj_b', 'private')
      mocks.memberRole.set('prj_b:usr_in', 'editor')
      mocks.memberRole.set('prj_b:usr_view', 'viewer')
    })

    it('refuses to link into a private project the actor cannot see or write', async () => {
      const { stored } = fixture()
      const body = {
        toProject: 'BILL',
        toEntityId: 'swent_b',
        type: 'depends-on' as const,
      }
      const hidden = await service.relate(
        'org_1',
        'prj_a',
        'swent_a',
        body,
        outsider
      )
      expect(hidden.error?.code).toBe('projects/project-not-found')
      const viewed = await service.relate(
        'org_1',
        'prj_a',
        'swent_a',
        body,
        viewer
      )
      expect(viewed.error?.code).toBe('projects/forbidden')
      expect(stored.size).toBe(0)
      const allowed = await service.relate(
        'org_1',
        'prj_a',
        'swent_a',
        body,
        member
      )
      expect(allowed.error).toBeNull()
    })

    it('leaves relations into a private project out of the detail of a non-member', async () => {
      fixture()
      const created = await service.relate('org_1', 'prj_a', 'swent_a', {
        toProject: 'BILL',
        toEntityId: 'swent_b',
        type: 'depends-on',
      })
      expect(created.error).toBeNull()
      const hidden = await service.detail('org_1', 'prj_a', 'swent_a', outsider)
      expect(hidden.data?.relations).toEqual([])
      expect(JSON.stringify(hidden.data)).not.toContain('BILL')
      const shown = await service.detail('org_1', 'prj_a', 'swent_a', member)
      expect(shown.data?.relations).toHaveLength(1)
    })
  })
})
