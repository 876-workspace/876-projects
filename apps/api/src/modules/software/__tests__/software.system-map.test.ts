import { beforeEach, describe, expect, it, vi } from 'vitest'

import { providers, setProvidersForTest } from '../../../providers/index.js'
import { completeProjectAccessPrisma } from '../../../test/project-access-prisma.js'

const repository = vi.hoisted(() => {
  const prismaProjects = vi.fn()
  const prismaProjectMember = vi.fn()
  return {
    SYSTEM_MAP_ENTITY_LIMIT: 5000,
    listSystemMapProjects: vi.fn(),
    listSystemMapApplications: vi.fn(),
    listSystemMapChildren: vi.fn(),
    listSystemMapRelations: vi.fn(),
    listSystemMapUnitPages: vi.fn(),
    listSystemMapWorkflowEntities: vi.fn(),
    prismaProjects,
    prismaProjectMember,
    prisma: {
      project: { findMany: prismaProjects },
      projectMember: { findFirst: prismaProjectMember },
    },
  }
})
vi.mock('../../../db/index.js', () => ({
  prisma: repository.prisma,
}))
vi.mock('../software.repository.js', () => repository)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn().mockResolvedValue({ id: 'tenant_1' }),
}))

import { systemMap } from '../software.system-map.js'

const projectA = { id: 'prj_a', key: 'ALPHA', name: 'Alpha project' }
const projectB = { id: 'prj_b', key: 'BRAVO', name: 'Bravo project' }

function entity(
  id: string,
  projectId: string,
  kind: string,
  extra: Record<string, unknown> = {}
) {
  return {
    id,
    projectId,
    parentEntityId: null,
    kind,
    key: `${id}-key`,
    name: `${id} name`,
    summary: null,
    docDepth: 'outline',
    ...extra,
  }
}

const appA = entity('app_a', 'prj_a', 'application')
const appB = entity('app_b', 'prj_b', 'application')
const svcA = entity('svc_a', 'prj_a', 'service', { parentEntityId: 'app_a' })

beforeEach(() => {
  vi.clearAllMocks()
  completeProjectAccessPrisma(repository.prisma, {
    organizationForTenant: (tenantId) =>
      tenantId === 'tenant_1' ? 'org_1' : null,
  })
  setProvidersForTest({
    identity: {
      ...providers.identity,
      loadCoreTeamPeople: async () => [
        {
          userId: 'usr_nonmember',
          membershipId: 'mem_nonmember',
          organizationRole: 'member',
          memberType: 'member',
          status: 'active',
          projectsAccess: true,
          permissions: ['projects.view'],
        },
      ],
    },
  })
  repository.listSystemMapProjects.mockImplementation(
    async (
      _t: string,
      restrict: Set<string> | null,
      excludeIds: readonly string[] = []
    ) => {
      const excluded = new Set(excludeIds)
      return [projectA, projectB].filter(
        (p) => (!restrict || restrict.has(p.id)) && !excluded.has(p.id)
      )
    }
  )
  repository.prismaProjects.mockResolvedValue([])
  repository.prismaProjectMember.mockResolvedValue(null)
  repository.listSystemMapApplications.mockImplementation(
    async (_t: string, ids: string[]) =>
      [appA, appB].filter((a) => ids.includes(a.projectId))
  )
  repository.listSystemMapChildren.mockImplementation(
    async (_t: string, ids: string[], parents: string[]) =>
      [svcA].filter(
        (c) =>
          ids.includes(c.projectId) &&
          c.parentEntityId !== null &&
          parents.includes(c.parentEntityId)
      )
  )
  repository.listSystemMapRelations.mockResolvedValue([
    {
      fromEntityId: 'app_a',
      type: 'depends-on',
      toEntity: { id: 'app_b', projectId: 'prj_b', archivedAt: null },
    },
    {
      fromEntityId: 'svc_a',
      type: 'calls',
      toEntity: { id: 'app_a', projectId: 'prj_a', archivedAt: null },
    },
  ])
  repository.listSystemMapUnitPages.mockResolvedValue([])
  repository.listSystemMapWorkflowEntities.mockResolvedValue([])
})

describe('systemMap', () => {
  it('returns both Applications and the relation between them', async () => {
    const result = await systemMap('org_1', null)
    expect(result.data?.applications.map((a) => a.entityId)).toEqual([
      'app_a',
      'app_b',
    ])
    expect(result.data?.applications[0]?.parts).toEqual([
      expect.objectContaining({ entityId: 'svc_a', kind: 'service' }),
    ])
    expect(result.data?.relations).toEqual([
      {
        fromEntityId: 'app_a',
        toEntityId: 'app_b',
        type: 'depends-on',
        crossProject: true,
      },
      {
        fromEntityId: 'svc_a',
        toEntityId: 'app_a',
        type: 'calls',
        crossProject: false,
      },
    ])
  })

  it('hides everything of an unreadable Project and nulls the relation target', async () => {
    const result = await systemMap('org_1', new Set(['prj_a']))
    expect(result.data?.applications.map((a) => a.entityId)).toEqual(['app_a'])
    expect(result.data?.relations[0]).toEqual({
      fromEntityId: 'app_a',
      toEntityId: null,
      type: 'depends-on',
      crossProject: true,
    })
    const serialized = JSON.stringify(result.data)
    for (const secret of ['app_b', 'prj_b', 'BRAVO', 'Bravo project'])
      expect(serialized).not.toContain(secret)
    expect(repository.listSystemMapApplications).toHaveBeenCalledWith(
      'tenant_1',
      ['prj_a'],
      200
    )
  })

  it('gives a null purpose when the overview is a stub or stale', async () => {
    repository.listSystemMapUnitPages.mockResolvedValue([
      {
        entityId: 'app_a',
        projectId: 'prj_a',
        unitStatus: 'stub',
        fields: { purpose: 'Placeholder' },
      },
      {
        entityId: 'app_b',
        projectId: 'prj_b',
        unitStatus: 'published',
        fields: { purpose: 'Bills customers.' },
      },
    ])
    const result = await systemMap('org_1', null)
    expect(result.data?.applications.map((a) => a.purpose)).toEqual([
      null,
      'Bills customers.',
    ])
  })

  it('lists workflows whose participants belong to more than one Application', async () => {
    const appA2 = entity('app_a2', 'prj_a', 'application')
    repository.listSystemMapApplications.mockResolvedValue([appA, appA2])
    repository.listSystemMapWorkflowEntities.mockResolvedValue([
      entity('wf_1', 'prj_a', 'workflow'),
      entity('wf_2', 'prj_a', 'workflow'),
    ])
    repository.listSystemMapUnitPages.mockImplementation(
      async (_t: string, kind: string) =>
        kind === 'workflow'
          ? [
              {
                entityId: 'wf_1',
                projectId: 'prj_a',
                unitStatus: 'draft',
                fields: {
                  participants: [
                    { entityKey: 'svc_a-key' },
                    { entityKey: 'app_a2-key' },
                  ],
                },
              },
              {
                entityId: 'wf_2',
                projectId: 'prj_a',
                unitStatus: 'draft',
                fields: {
                  participants: [
                    { entityKey: 'app_a-key' },
                    { entityKey: 'svc_a-key' },
                  ],
                },
              },
            ]
          : []
    )
    const result = await systemMap('org_1', null)
    expect(result.data?.endToEndWorkflows).toEqual([
      {
        entityId: 'wf_1',
        projectKey: 'ALPHA',
        name: 'wf_1 name',
        applications: ['app_a name', 'app_a2 name'],
      },
    ])
  })

  it('marks the response truncated when more Applications exist than the limit', async () => {
    repository.listSystemMapApplications.mockResolvedValue(
      Array.from({ length: 201 }, (_, i) =>
        entity(`app_${i}`, 'prj_a', 'application')
      )
    )
    const result = await systemMap('org_1', null)
    expect(result.data?.applications).toHaveLength(200)
    expect(result.data?.truncated).toBe(true)
  })

  it('excludes private projects for a non-member person actor (Should fix 2)', async () => {
    repository.prismaProjects.mockResolvedValueOnce([
      { id: 'prj_b', tenantId: 'tenant_1', visibility: 'private' },
    ])
    repository.prismaProjectMember.mockResolvedValueOnce(null)

    const result = await systemMap('org_1', null, {
      kind: 'person',
      userId: 'usr_nonmember',
      executionId: null,
      delegatedProjectId: null,
    })
    expect(result.error).toBeNull()
    expect(result.data?.applications.map((a) => a.entityId)).toEqual(['app_a'])
    expect(repository.listSystemMapProjects).toHaveBeenCalledWith(
      'tenant_1',
      null,
      ['prj_b']
    )
    expect(JSON.stringify(result.data)).not.toContain('prj_b')
  })
})
