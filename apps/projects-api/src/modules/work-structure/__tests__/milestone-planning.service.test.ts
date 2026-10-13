import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tenants, core, repository } = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  core: { retrieveMilestone: vi.fn() },
  repository: {
    listMilestonePlanning: vi.fn(),
    hasMilestoneDependencyPath: vi.fn(),
    createMilestoneDependencyIfAcyclic: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => tenants)
vi.mock('../work-structure.service.js', () => core)
vi.mock('../milestone-planning.repository.js', () => repository)

const service = await import('../milestone-planning.service.js')

const tenant = { id: 'tenant_1' }
const milestone = {
  id: 'milestone_1',
  tenantId: tenant.id,
  projectId: 'project_1',
  key: 'milestone-one',
  name: 'Milestone One',
  status: 'open',
  description: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  tenants.resolveTenant.mockResolvedValue(tenant)
  core.retrieveMilestone.mockResolvedValue({ data: milestone, error: null })
  repository.listMilestonePlanning.mockResolvedValue({
    sections: [],
    exitCriteria: [],
    dependencies: [],
    hasMore: { sections: false, exitCriteria: false, dependencies: false },
  })
  repository.hasMilestoneDependencyPath.mockResolvedValue(false)
  repository.createMilestoneDependencyIfAcyclic.mockResolvedValue({
    row: {
      id: 'msdep_1',
      tenantId: tenant.id,
      predecessorMilestoneId: 'milestone_0',
      successorMilestoneId: milestone.id,
      createdAt: 1n,
    },
    createsCycle: false,
  })
})

describe('Milestone planning service', () => {
  it('returns a bounded planning projection with truncation metadata', async () => {
    repository.listMilestonePlanning.mockResolvedValue({
      sections: [],
      exitCriteria: [],
      dependencies: [],
      hasMore: { sections: true, exitCriteria: false, dependencies: true },
    })

    const result = await service.retrieveMilestonePlanning(
      'org_1',
      milestone.id
    )

    expect(result.data).toMatchObject({
      object: 'projects.milestone-planning',
      milestoneId: milestone.id,
      hasMore: { sections: true, exitCriteria: false, dependencies: true },
    })
    expect(repository.listMilestonePlanning).toHaveBeenCalledWith(
      tenant.id,
      milestone.id
    )
  })

  it('rejects a self dependency without attempting a graph write', async () => {
    const result = await service.createMilestoneDependency(
      'org_1',
      milestone.id,
      {
        predecessorMilestoneId: milestone.id,
      }
    )

    expect(result.error?.code).toBe('projects/dependency-cycle')
    expect(repository.createMilestoneDependencyIfAcyclic).not.toHaveBeenCalled()
  })

  it('rejects a dependency that would create a cycle', async () => {
    repository.createMilestoneDependencyIfAcyclic.mockResolvedValue({
      row: null,
      createsCycle: true,
    })

    const result = await service.createMilestoneDependency(
      'org_1',
      milestone.id,
      {
        predecessorMilestoneId: 'milestone_0',
      }
    )

    expect(result.error?.code).toBe('projects/dependency-cycle')
  })

  it('rejects dependencies across Projects in the same tenant', async () => {
    core.retrieveMilestone.mockImplementation(
      async (_org: string, id: string) => ({
        data: {
          ...milestone,
          id,
          projectId: id === milestone.id ? 'project_1' : 'project_2',
        },
        error: null,
      })
    )

    const result = await service.createMilestoneDependency(
      'org_1',
      milestone.id,
      {
        predecessorMilestoneId: 'milestone_0',
      }
    )

    expect(result.error?.code).toBe('projects/milestone-not-found')
    expect(repository.createMilestoneDependencyIfAcyclic).not.toHaveBeenCalled()
  })
})
