import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tenants, core, repository } = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  core: { retrieveGoal: vi.fn() },
  repository: {
    listGoalPlanning: vi.fn(),
    hasGoalDependencyPath: vi.fn(),
    createGoalDependencyIfAcyclic: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => tenants)
vi.mock('../work-structure.service.js', () => core)
vi.mock('../goal-planning.repository.js', () => repository)

const service = await import('../goal-planning.service.js')

const tenant = { id: 'tenant_1' }
const goal = {
  id: 'goal_1',
  tenantId: tenant.id,
  projectId: 'project_1',
  key: 'goal-one',
  name: 'Goal One',
  status: 'open',
  description: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  tenants.resolveTenant.mockResolvedValue(tenant)
  core.retrieveGoal.mockResolvedValue({ data: goal, error: null })
  repository.listGoalPlanning.mockResolvedValue({
    sections: [],
    exitCriteria: [],
    dependencies: [],
    hasMore: { sections: false, exitCriteria: false, dependencies: false },
  })
  repository.hasGoalDependencyPath.mockResolvedValue(false)
  repository.createGoalDependencyIfAcyclic.mockResolvedValue({
    row: {
      id: 'msdep_1',
      tenantId: tenant.id,
      predecessorGoalId: 'goal_0',
      successorGoalId: goal.id,
      createdAt: 1n,
    },
    createsCycle: false,
  })
})

describe('Goal planning service', () => {
  it('returns a bounded planning projection with truncation metadata', async () => {
    repository.listGoalPlanning.mockResolvedValue({
      sections: [],
      exitCriteria: [],
      dependencies: [],
      hasMore: { sections: true, exitCriteria: false, dependencies: true },
    })

    const result = await service.retrieveGoalPlanning(
      'org_1',
      goal.id
    )

    expect(result.data).toMatchObject({
      object: 'projects.goal-planning',
      goalId: goal.id,
      hasMore: { sections: true, exitCriteria: false, dependencies: true },
    })
    expect(repository.listGoalPlanning).toHaveBeenCalledWith(
      tenant.id,
      goal.id
    )
  })

  it('rejects a self dependency without attempting a graph write', async () => {
    const result = await service.createGoalDependency(
      'org_1',
      goal.id,
      {
        predecessorGoalId: goal.id,
      }
    )

    expect(result.error?.code).toBe('projects/dependency-cycle')
    expect(repository.createGoalDependencyIfAcyclic).not.toHaveBeenCalled()
  })

  it('rejects a dependency that would create a cycle', async () => {
    repository.createGoalDependencyIfAcyclic.mockResolvedValue({
      row: null,
      createsCycle: true,
    })

    const result = await service.createGoalDependency(
      'org_1',
      goal.id,
      {
        predecessorGoalId: 'goal_0',
      }
    )

    expect(result.error?.code).toBe('projects/dependency-cycle')
  })

  it('rejects dependencies across Projects in the same tenant', async () => {
    core.retrieveGoal.mockImplementation(
      async (_org: string, id: string) => ({
        data: {
          ...goal,
          id,
          projectId: id === goal.id ? 'project_1' : 'project_2',
        },
        error: null,
      })
    )

    const result = await service.createGoalDependency(
      'org_1',
      goal.id,
      {
        predecessorGoalId: 'goal_0',
      }
    )

    expect(result.error?.code).toBe('projects/goal-not-found')
    expect(repository.createGoalDependencyIfAcyclic).not.toHaveBeenCalled()
  })
})
