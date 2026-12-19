import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  layoutsRepo,
  projectCustomFieldsRepo,
  repository,
  tenants,
  projects,
  issues,
  taskListsRepo,
  cyclesRepo,
} = vi.hoisted(() => ({
  layoutsRepo: {
    listLayouts: vi.fn(),
    retrieveLayout: vi.fn(),
    createLayout: vi.fn(),
    updateLayout: vi.fn(),
    softDeleteLayout: vi.fn(),
    clearDefaultInScope: vi.fn(),
  },
  projectCustomFieldsRepo: {
    listProjectCustomFields: vi.fn(),
    retrieveProjectCustomField: vi.fn(),
    retrieveProjectCustomFieldByKey: vi.fn(),
    createProjectCustomField: vi.fn(),
    updateProjectCustomField: vi.fn(),
    archiveProjectCustomField: vi.fn(),
    listProjectCustomFieldValues: vi.fn(),
    listProjectCustomFieldValuesForProjects: vi.fn(),
    upsertProjectCustomFieldValue: vi.fn(),
    clearProjectCustomFieldValue: vi.fn(),
  },
  repository: {
    listWorkItemTypes: vi.fn(),
    retrieveWorkItemType: vi.fn(),
    retrieveWorkItemTypeByKey: vi.fn(),
    retrieveDefaultWorkItemType: vi.fn(),
    createWorkItemType: vi.fn(),
    createDefaultWorkItemType: vi.fn(),
    updateWorkItemType: vi.fn(),
    updateDefaultWorkItemType: vi.fn(),
    archiveWorkItemType: vi.fn(),
    countIssuesForWorkItemType: vi.fn(),
    countProjectsDefaultingToWorkItemType: vi.fn(),
    listWorkflowStates: vi.fn(),
    listAllWorkflowStates: vi.fn(),
    retrieveWorkflowState: vi.fn(),
    retrieveWorkflowStateByKey: vi.fn(),
    retrieveDefaultWorkflowState: vi.fn(),
    createWorkflowState: vi.fn(),
    createDefaultWorkflowState: vi.fn(),
    updateWorkflowState: vi.fn(),
    updateDefaultWorkflowState: vi.fn(),
    archiveWorkflowState: vi.fn(),
    countActiveWorkflowStates: vi.fn(),
    countIssuesForWorkflowState: vi.fn(),
    listGoals: vi.fn(),
    isGoalTeamAvailable: vi.fn(),
    retrieveGoal: vi.fn(),
    retrieveGoalByKey: vi.fn(),
    createGoal: vi.fn(),
    updateGoal: vi.fn(),
    deleteGoal: vi.fn(),
    listCustomFields: vi.fn(),
    retrieveCustomField: vi.fn(),
    retrieveCustomFieldByKey: vi.fn(),
    createCustomField: vi.fn(),
    updateCustomField: vi.fn(),
    archiveCustomField: vi.fn(),
    listCustomFieldValues: vi.fn(),
    upsertCustomFieldValue: vi.fn(),
    clearCustomFieldValue: vi.fn(),
    seedMissing: vi.fn(),
    seedPreset: vi.fn(),
  },
  tenants: { resolveTenant: vi.fn(), setPresetKey: vi.fn() },
  projects: { resolveProject: vi.fn() },
  issues: { resolveIssue: vi.fn() },
  taskListsRepo: {
    listTaskLists: vi.fn(),
    retrieveTaskList: vi.fn(),
    createTaskList: vi.fn(),
    updateTaskList: vi.fn(),
    softDeleteTaskList: vi.fn(),
    taskListProgress: vi.fn(),
    countProjectTaskLists: vi.fn(),
    listProjectIssuesForBreakdown: vi.fn(),
    assignIssuesToTaskList: vi.fn(),
  },
  cyclesRepo: {
    listCycles: vi.fn(),
    retrieveCycle: vi.fn(),
    retrieveCycleByNumber: vi.fn(),
    maxCycleNumber: vi.fn(),
    createCycle: vi.fn(),
    updateCycle: vi.fn(),
    softDeleteCycle: vi.fn(),
    cycleProgress: vi.fn(),
    cycleThroughput: vi.fn(),
    assignIssuesToCycle: vi.fn(),
    unassignIssueFromCycle: vi.fn(),
  },
}))

vi.mock('../work-structure.repository.js', () => repository)
vi.mock('../task-lists.repository.js', () => taskListsRepo)
vi.mock('../cycles.repository.js', () => cyclesRepo)
vi.mock('../../tenants/index.js', () => tenants)
vi.mock('../../projects/index.js', () => projects)
vi.mock('../../issues/index.js', () => issues)

vi.mock('../../layouts/layouts.repository.js', () => layoutsRepo)
vi.mock(
  '../../custom-fields/project-custom-fields.repository.js',
  () => projectCustomFieldsRepo
)
const service = await import('../work-structure.service.js')

const SECOND = 1787767200n

const tenant = {
  id: 'prjten_1',
  organizationId: 'org_1',
  presetKey: 'software-development',
}

const project = { id: 'prj_1', tenantId: tenant.id, key: 'CONSOLE' }

const typeRow = {
  id: 'wit_task_1',
  tenantId: tenant.id,
  key: 'task',
  name: 'Task',
  iconKey: 'check-square',
  color: '#2563eb',
  hierarchyLevel: 1,
  description: null,
  isDefault: true,
  position: 1,
  archivedAt: null,
  createdAt: SECOND,
  updatedAt: SECOND,
}

const stateRow = {
  id: 'wfs_todo_1',
  tenantId: tenant.id,
  key: 'todo',
  name: 'To do',
  category: 'unstarted',
  color: '#64748b',
  description: null,
  isDefault: true,
  position: 1,
  archivedAt: null,
  createdAt: SECOND,
  updatedAt: SECOND,
}

const goalRow = {
  id: 'ms_1',
  tenantId: tenant.id,
  projectId: project.id,
  parentGoalId: null,
  key: 'v1',
  name: 'Version 1',
  description: null,
  status: 'open',
  startDate: SECOND,
  targetDate: SECOND + 100000n,
  completedAt: null,
  position: 0,
  deletedAt: null,
  createdAt: SECOND,
  updatedAt: SECOND,
}

const fieldRow = {
  id: 'cf_1',
  tenantId: tenant.id,
  key: 'severity',
  label: 'Severity',
  fieldType: 'select',
  options: [
    { key: 'low', label: 'Low' },
    { key: 'high', label: 'High' },
  ],
  required: false,
  description: null,
  position: 0,
  archivedAt: null,
  createdAt: SECOND,
  updatedAt: SECOND,
  types: [],
}

function resetRepositoryDefaults() {
  repository.listWorkItemTypes.mockResolvedValue([])
  repository.retrieveWorkItemType.mockResolvedValue(null)
  repository.retrieveWorkItemTypeByKey.mockResolvedValue(null)
  repository.retrieveDefaultWorkItemType.mockResolvedValue(typeRow)
  repository.createWorkItemType.mockImplementation(async (data) => ({
    description: null,
    archivedAt: null,
    position: 0,
    isDefault: false,
    hierarchyLevel: 1,
    ...data,
  }))
  repository.updateWorkItemType.mockImplementation(
    async (_tenantId, _id, patch) => ({ ...typeRow, ...patch })
  )
  repository.createDefaultWorkItemType.mockImplementation(
    async (_tenantId, data) => ({ ...typeRow, ...data, isDefault: true })
  )
  repository.updateDefaultWorkItemType.mockImplementation(
    async (_tenantId, _id, patch) => ({ ...typeRow, ...patch, isDefault: true })
  )
  repository.countIssuesForWorkItemType.mockResolvedValue(0)
  repository.countProjectsDefaultingToWorkItemType.mockResolvedValue(0)
  repository.listWorkflowStates.mockResolvedValue([])
  repository.retrieveWorkflowState.mockResolvedValue(null)
  repository.retrieveWorkflowStateByKey.mockResolvedValue(null)
  repository.retrieveDefaultWorkflowState.mockResolvedValue(stateRow)
  repository.createWorkflowState.mockImplementation(async (data) => ({
    description: null,
    archivedAt: null,
    position: 0,
    isDefault: false,
    ...data,
  }))
  repository.updateWorkflowState.mockImplementation(
    async (_tenantId, _id, patch) => ({ ...stateRow, ...patch })
  )
  repository.createDefaultWorkflowState.mockImplementation(
    async (_tenantId, data) => ({ ...stateRow, ...data, isDefault: true })
  )
  repository.updateDefaultWorkflowState.mockImplementation(
    async (_tenantId, _id, patch) => ({
      ...stateRow,
      ...patch,
      isDefault: true,
    })
  )
  repository.countActiveWorkflowStates.mockResolvedValue(3)
  repository.countIssuesForWorkflowState.mockResolvedValue(0)
  repository.listGoals.mockResolvedValue([])
  repository.retrieveGoal.mockResolvedValue(null)
  repository.retrieveGoalByKey.mockResolvedValue(null)
  repository.createGoal.mockImplementation(async (data) => ({
    description: null,
    status: 'open',
    startDate: null,
    targetDate: null,
    completedAt: null,
    position: 0,
    deletedAt: null,
    ...data,
  }))
  repository.updateGoal.mockImplementation(
    async (_tenantId, _id, patch) => ({ ...goalRow, ...patch })
  )
  repository.deleteGoal.mockResolvedValue({
    status: 'deleted',
    clearedIssueCount: 0,
  })
  repository.listCustomFields.mockResolvedValue([])
  repository.retrieveCustomField.mockResolvedValue(null)
  repository.retrieveCustomFieldByKey.mockResolvedValue(null)
  repository.createCustomField.mockImplementation(async (data) => ({
    options: undefined,
    required: false,
    description: null,
    position: 0,
    archivedAt: null,
    types: [],
    ...data,
  }))
  repository.updateCustomField.mockImplementation(
    async (_tenantId, _id, patch) => ({ ...fieldRow, ...patch })
  )
  repository.listCustomFieldValues.mockResolvedValue([])
  repository.upsertCustomFieldValue.mockImplementation(async (data) => ({
    ...data,
    field: await repository.retrieveCustomField(data.tenantId, data.fieldId),
  }))
  repository.seedMissing.mockResolvedValue(undefined)
}

beforeEach(() => {
  layoutsRepo.listLayouts.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFields.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValues.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValuesForProjects.mockResolvedValue(
    []
  )
  vi.clearAllMocks()
  resetRepositoryDefaults()
  tenants.resolveTenant.mockResolvedValue(tenant)
  tenants.setPresetKey.mockResolvedValue(undefined)
  projects.resolveProject.mockResolvedValue(project)
  issues.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })
})

describe('listWorkItemTypes', () => {
  it('serializes every type with its discriminator', async () => {
    repository.listWorkItemTypes.mockResolvedValue([typeRow])

    const result = await service.listWorkItemTypes('org_1')

    expect(result.error).toBeNull()
    expect(result.data).toHaveLength(1)
    expect(result.data?.[0]).toMatchObject({
      object: 'projects.work-item-type',
      key: 'task',
    })
  })

  it('reports tenant-not-found for an unprovisioned organization', async () => {
    tenants.resolveTenant.mockResolvedValue(null)

    const result = await service.listWorkItemTypes('org_missing')

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/tenant-not-found')
  })
})

describe('createWorkItemType', () => {
  it('mints a wit_ id for the new type', async () => {
    const result = await service.createWorkItemType('org_1', {
      key: 'bug',
      name: 'Bug',
      iconKey: 'bug',
      color: '#dc2626',
      hierarchyLevel: 1,
    })

    expect(result.error).toBeNull()
    expect(result.data?.id.startsWith('wit_')).toBe(true)
    expect(result.data?.key).toBe('bug')
  })

  it('rejects a duplicate key with work-item-type-key-taken', async () => {
    repository.retrieveWorkItemTypeByKey.mockResolvedValue(typeRow)

    const result = await service.createWorkItemType('org_1', {
      key: 'task',
      name: 'Task',
      iconKey: 'check-square',
      color: '#2563eb',
      hierarchyLevel: 1,
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/work-item-type-key-taken')
  })

  it('promotes a requested default through the atomic repository', async () => {
    await service.createWorkItemType('org_1', {
      key: 'bug',
      name: 'Bug',
      iconKey: 'bug',
      color: '#dc2626',
      hierarchyLevel: 1,
      isDefault: true,
    })

    expect(repository.createDefaultWorkItemType).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ key: 'bug', isDefault: true }),
      expect.any(BigInt)
    )
    expect(repository.createWorkItemType).not.toHaveBeenCalled()
  })

  it('automatically makes the first work item type the default', async () => {
    repository.retrieveDefaultWorkItemType.mockResolvedValue(null)

    const result = await service.createWorkItemType('org_1', {
      key: 'task',
      name: 'Task',
      iconKey: 'check-square',
      color: '#2563eb',
      hierarchyLevel: 1,
    })

    expect(result.data?.isDefault).toBe(true)
    expect(repository.createDefaultWorkItemType).toHaveBeenCalled()
  })

  it('leaves the configured default alone for a non-default type', async () => {
    await service.createWorkItemType('org_1', {
      key: 'bug',
      name: 'Bug',
      iconKey: 'bug',
      color: '#dc2626',
      hierarchyLevel: 1,
    })

    expect(repository.createDefaultWorkItemType).not.toHaveBeenCalled()
    expect(repository.createWorkItemType).toHaveBeenCalled()
  })
})

describe('retrieveWorkItemType', () => {
  it('returns the serialized type by id', async () => {
    repository.retrieveWorkItemType.mockResolvedValue(typeRow)

    const result = await service.retrieveWorkItemType('org_1', 'wit_task_1')

    expect(result.data?.id).toBe('wit_task_1')
  })

  it('reports work-item-type-not-found for an unknown id', async () => {
    const result = await service.retrieveWorkItemType('org_1', 'wit_missing')

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/work-item-type-not-found')
  })
})

describe('updateWorkItemType', () => {
  it('applies a rename to the existing type', async () => {
    repository.retrieveWorkItemType.mockResolvedValue(typeRow)

    const result = await service.updateWorkItemType('org_1', 'wit_task_1', {
      name: 'Chore',
    })

    expect(result.data?.name).toBe('Chore')
  })

  it('promotes a replacement default atomically', async () => {
    repository.retrieveWorkItemType.mockResolvedValue({
      ...typeRow,
      id: 'wit_bug_1',
      key: 'bug',
      isDefault: false,
    })

    const result = await service.updateWorkItemType('org_1', 'wit_bug_1', {
      isDefault: true,
    })

    expect(result.error).toBeNull()
    expect(repository.updateDefaultWorkItemType).toHaveBeenCalledWith(
      tenant.id,
      'wit_bug_1',
      expect.objectContaining({ isDefault: true }),
      expect.any(BigInt)
    )
  })

  it('refuses to unset the current default work item type', async () => {
    repository.retrieveWorkItemType.mockResolvedValue(typeRow)

    const result = await service.updateWorkItemType('org_1', 'wit_task_1', {
      isDefault: false,
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/default-work-item-type-required')
    expect(repository.updateWorkItemType).not.toHaveBeenCalled()
  })

  it('reports work-item-type-not-found for an unknown id', async () => {
    const result = await service.updateWorkItemType('org_1', 'wit_missing', {
      name: 'Chore',
    })

    expect(result.error?.code).toBe('projects/work-item-type-not-found')
  })
})

describe('removeWorkItemType', () => {
  it('archives a replaceable type and reports the deletion envelope', async () => {
    repository.retrieveWorkItemType.mockResolvedValue({
      ...typeRow,
      isDefault: false,
    })

    const result = await service.removeWorkItemType('org_1', 'wit_task_1')

    expect(repository.archiveWorkItemType).toHaveBeenCalledWith(
      tenant.id,
      'wit_task_1',
      expect.any(BigInt)
    )
    expect(result.data).toEqual({
      object: 'projects.work-item-type',
      id: 'wit_task_1',
      deleted: true,
    })
  })

  it('refuses to archive the default work item type', async () => {
    repository.retrieveWorkItemType.mockResolvedValue(typeRow)

    const result = await service.removeWorkItemType('org_1', 'wit_task_1')

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/default-work-item-type-required')
    expect(repository.archiveWorkItemType).not.toHaveBeenCalled()
  })

  it('reports work-item-type-not-found for an unknown id', async () => {
    const result = await service.removeWorkItemType('org_1', 'wit_missing')

    expect(result.error?.code).toBe('projects/work-item-type-not-found')
  })

  it('refuses to remove a type still used by an issue', async () => {
    repository.retrieveWorkItemType.mockResolvedValue({
      ...typeRow,
      isDefault: false,
    })
    repository.countIssuesForWorkItemType.mockResolvedValue(2)

    const result = await service.removeWorkItemType('org_1', 'wit_task_1')

    expect(result.error?.code).toBe('projects/work-item-type-in-use')
    expect(repository.archiveWorkItemType).not.toHaveBeenCalled()
  })

  it('does not archive a type that is still the default for an active Project', async () => {
    repository.retrieveWorkItemType.mockResolvedValue({ ...typeRow, isDefault: false })
    repository.countProjectsDefaultingToWorkItemType.mockResolvedValue(1)
    const result = await service.removeWorkItemType('org_1', typeRow.id)
    expect(result.error?.code).toBe('projects/work-item-type-in-use')
    expect(repository.archiveWorkItemType).not.toHaveBeenCalled()
  })
})

describe('workflow states', () => {
  it('keeps workflow categories in their lifecycle order', async () => {
    repository.listWorkflowStates.mockResolvedValue([
      { ...stateRow, key: 'done', category: 'completed', position: 0 },
      { ...stateRow, key: 'todo', category: 'unstarted', position: 10 },
    ])
    const result = await service.listWorkflowStates('org_1')
    expect(result.data?.map((state) => state.key)).toEqual(['todo', 'done'])
  })

  it('resolves only the Team workflow when it has been customized', async () => {
    const teamState = { ...stateRow, key: 'review', isDefault: true }
    repository.listWorkflowStates.mockResolvedValue([teamState])
    repository.retrieveWorkflowStateByKey.mockResolvedValue(stateRow)

    expect(await service.resolveWorkflowStateByKey('tenant_1', 'review', 'team_1')).toEqual(teamState)
    expect(await service.resolveWorkflowStateByKey('tenant_1', 'todo', 'team_1')).toBeNull()
    expect(await service.resolveDefaultWorkflowState('tenant_1', 'team_1')).toEqual(teamState)
    expect(repository.retrieveWorkflowStateByKey).not.toHaveBeenCalled()
  })

  it('falls back to tenant states for an uncustomized Team', async () => {
    repository.retrieveWorkflowStateByKey.mockResolvedValue(stateRow)
    expect(await service.resolveWorkflowStateByKey('tenant_1', 'todo', 'team_1')).toEqual(stateRow)
    expect(repository.retrieveWorkflowStateByKey).toHaveBeenCalledWith('tenant_1', 'todo')
  })

  it('lists serialized states for the tenant', async () => {
    repository.listWorkflowStates.mockResolvedValue([stateRow])

    const result = await service.listWorkflowStates('org_1')

    expect(result.data?.[0]).toMatchObject({
      object: 'projects.workflow-state',
      key: 'todo',
      category: 'unstarted',
    })
  })

  it('lists visible states tagged with their owning Team', async () => {
    repository.listAllWorkflowStates.mockResolvedValue({
      states: [
        { ...stateRow, id: 'wfs_a', key: 'todo', teamId: null },
        { ...stateRow, id: 'wfs_b', key: 'review', teamId: 'team_1' },
      ],
      teams: [{ id: 'team_1', name: 'Alpha' }],
    })

    const result = await service.listVisibleWorkflowStates('org_1')

    expect(result.data?.map((s) => [s.key, s.team])).toEqual([
      ['review', { id: 'team_1', name: 'Alpha' }],
      ['todo', null],
    ])
  })

  it('mints a wfs_ id for a new state', async () => {
    const result = await service.createWorkflowState('org_1', {
      key: 'in-review',
      name: 'In review',
      category: 'started',
      color: '#d97706',
    })

    expect(result.data?.id.startsWith('wfs_')).toBe(true)
  })

  it('automatically makes the first workflow state the default', async () => {
    repository.retrieveDefaultWorkflowState.mockResolvedValue(null)

    const result = await service.createWorkflowState('org_1', {
      key: 'todo',
      name: 'To do',
      category: 'unstarted',
      color: '#64748b',
    })

    expect(result.data?.isDefault).toBe(true)
    expect(repository.createDefaultWorkflowState).toHaveBeenCalled()
  })

  it('promotes a replacement workflow default atomically', async () => {
    repository.retrieveWorkflowState.mockResolvedValue({
      ...stateRow,
      id: 'wfs_review_1',
      key: 'in-review',
      isDefault: false,
    })

    const result = await service.updateWorkflowState('org_1', 'wfs_review_1', {
      isDefault: true,
    })

    expect(result.error).toBeNull()
    expect(repository.updateDefaultWorkflowState).toHaveBeenCalledWith(
      tenant.id,
      'wfs_review_1',
      expect.objectContaining({ isDefault: true }),
      expect.any(BigInt)
    )
  })

  it('refuses to unset the current default workflow state', async () => {
    repository.retrieveWorkflowState.mockResolvedValue(stateRow)

    const result = await service.updateWorkflowState('org_1', 'wfs_todo_1', {
      isDefault: false,
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/default-workflow-state-required')
    expect(repository.updateWorkflowState).not.toHaveBeenCalled()
  })

  it('does not mutate Team states through tenant workflow endpoints', async () => {
    repository.retrieveWorkflowState.mockResolvedValue({
      ...stateRow,
      teamId: 'team_1',
      isDefault: false,
    })

    const updated = await service.updateWorkflowState('org_1', stateRow.id, {
      name: 'Changed',
    })
    const removed = await service.removeWorkflowState('org_1', stateRow.id)
    expect(updated.error?.code).toBe('projects/workflow-state-not-found')
    expect(removed.error?.code).toBe('projects/workflow-state-not-found')
    expect(repository.updateWorkflowState).not.toHaveBeenCalled()
    expect(repository.archiveWorkflowState).not.toHaveBeenCalled()
  })

  it('rejects a duplicate state key', async () => {
    repository.retrieveWorkflowStateByKey.mockResolvedValue(stateRow)

    const result = await service.createWorkflowState('org_1', {
      key: 'todo',
      name: 'To do',
      category: 'unstarted',
      color: '#64748b',
    })

    expect(result.error?.code).toBe('projects/workflow-state-key-taken')
  })

  it('refuses to delete the default state', async () => {
    repository.retrieveWorkflowState.mockResolvedValue({
      ...stateRow,
      isDefault: true,
    })

    const result = await service.removeWorkflowState('org_1', 'wfs_todo_1')

    expect(result.error?.code).toBe('projects/default-workflow-state-required')
    expect(repository.archiveWorkflowState).not.toHaveBeenCalled()
  })

  it('refuses to delete the last remaining state', async () => {
    repository.retrieveWorkflowState.mockResolvedValue({
      ...stateRow,
      isDefault: false,
    })
    repository.countActiveWorkflowStates.mockResolvedValue(1)

    const result = await service.removeWorkflowState('org_1', 'wfs_todo_1')

    expect(result.error?.code).toBe('projects/workflow-state-required')
  })

  it('refuses to delete a state still used by an issue', async () => {
    repository.retrieveWorkflowState.mockResolvedValue({
      ...stateRow,
      isDefault: false,
    })
    repository.countIssuesForWorkflowState.mockResolvedValue(1)

    const result = await service.removeWorkflowState('org_1', 'wfs_todo_1')

    expect(result.error?.code).toBe('projects/workflow-state-in-use')
  })

  it('deletes a replaceable unused state', async () => {
    repository.retrieveWorkflowState.mockResolvedValue({
      ...stateRow,
      isDefault: false,
    })

    const result = await service.removeWorkflowState('org_1', 'wfs_todo_1')

    expect(result.data).toEqual({
      object: 'projects.workflow-state',
      id: 'wfs_todo_1',
      deleted: true,
    })
  })
})

describe('goals', () => {
  it('rejects Goal labels and run details without persisting the changes', async () => {
    const created = await service.createGoal('org_1', {
      projectId: 'prj_1',
      key: 'storage-access',
      name: 'Storage Wave 1',
    })
    expect(created.error?.message).toContain('TITLE_LABEL_CODE')
    expect(repository.createGoal).not.toHaveBeenCalled()

    repository.retrieveGoal.mockResolvedValue(goalRow)
    const updated = await service.updateGoal('org_1', 'ms_1', {
      summary: 'Use Sonnet with high effort.',
    })
    expect(updated.error?.message).toContain('RECORD_RUN_DETAIL')
    expect(repository.updateGoal).not.toHaveBeenCalled()
  })

  it('filters by Team and person together before loading any Goals', async () => {
    repository.listGoals.mockResolvedValue([])
    await service.listGoals('org_1', 'prj_1', 'open', undefined, { teamId: 'team_a', ownerUserId: 'usr_1' })
    expect(repository.listGoals).toHaveBeenCalledWith('prjten_1', 'prj_1', 'open', undefined, {
      teamId: 'team_a', ownerUserId: 'usr_1',
    })
  })

  it('does not write an owner or Team when the Team is outside the Goal Project', async () => {
    repository.isGoalTeamAvailable.mockResolvedValue(false)
    const result = await service.createGoal('org_1', {
      projectId: 'prj_1', key: 'deliver', name: 'Deliver release',
      teamId: 'team_elsewhere', ownerUserId: 'usr_1',
    })
    expect(result.error?.code).toBe('projects/team-not-in-project')
    expect(repository.createGoal).not.toHaveBeenCalled()
  })

  it('lists goals scoped to the project', async () => {
    repository.listGoals.mockResolvedValue([goalRow])

    const result = await service.listGoals('org_1', 'prj_1')

    expect(repository.listGoals).toHaveBeenCalledWith(
      tenant.id,
      project.id,
      undefined,
      undefined,
      undefined
    )
    expect(result.data?.[0]).toMatchObject({
      object: 'projects.goal',
      key: 'v1',
    })
  })

  it('reports project-not-found for an unknown project', async () => {
    projects.resolveProject.mockResolvedValue(null)

    const result = await service.listGoals('org_1', 'prj_missing')

    expect(result.error?.code).toBe('projects/project-not-found')
  })

  it('mints an ms_ id for a new goal', async () => {
    const result = await service.createGoal('org_1', {
      projectId: 'prj_1',
      key: 'v2',
      name: 'Version 2',
    })

    expect(result.data?.id.startsWith('ms_')).toBe(true)
  })

  it('rejects a duplicate goal key within the project', async () => {
    repository.retrieveGoalByKey.mockResolvedValue(goalRow)

    const result = await service.createGoal('org_1', {
      projectId: 'prj_1',
      key: 'v1',
      name: 'Version 1 again',
    })

    expect(result.error?.code).toBe('projects/goal-key-taken')
  })

  it('stamps completion when a goal transitions to completed', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)

    await service.updateGoal('org_1', 'ms_1', { status: 'completed' })

    const patch = repository.updateGoal.mock.calls[0]?.[2] as
      Record<string, unknown> | undefined
    expect(typeof patch?.completedAt).toBe('bigint')
  })

  it('clears completion when a goal reopens', async () => {
    repository.retrieveGoal.mockResolvedValue({
      ...goalRow,
      status: 'completed',
    })

    await service.updateGoal('org_1', 'ms_1', { status: 'open' })

    const patch = repository.updateGoal.mock.calls[0]?.[2] as
      Record<string, unknown> | undefined
    expect(patch?.completedAt).toBeNull()
  })

  it('trims goal summaries on update and clears whitespace-only summaries to null', async () => {
    repository.retrieveGoal.mockResolvedValue({
      ...goalRow,
      summary: 'Old summary',
    })

    const trimmed = await service.updateGoal('org_1', 'ms_1', {
      summary: '  Clear one-sentence outcome  ',
    })
    expect(trimmed.error).toBeNull()
    expect(repository.updateGoal).toHaveBeenLastCalledWith(
      tenant.id,
      'ms_1',
      expect.objectContaining({ summary: 'Clear one-sentence outcome' }),
      undefined
    )
    expect(trimmed.data?.summary).toBe('Clear one-sentence outcome')

    const cleared = await service.updateGoal('org_1', 'ms_1', {
      summary: '   ',
    })
    expect(cleared.error).toBeNull()
    expect(repository.updateGoal).toHaveBeenLastCalledWith(
      tenant.id,
      'ms_1',
      expect.objectContaining({ summary: null }),
      undefined
    )
    expect(cleared.data?.summary).toBeNull()
  })

  it('previews the same summary normalization without writing a Goal', async () => {
    repository.retrieveGoal.mockResolvedValue({ ...goalRow, summary: 'Old summary' })
    const preview = await service.updateGoal('org_1', 'ms_1', {
      summary: '  Ship the revised workflow  ',
    }, { dryRun: true })
    expect(preview.data?.summary).toBe('Ship the revised workflow')
    expect(repository.updateGoal).not.toHaveBeenCalled()
    const applied = await service.updateGoal('org_1', 'ms_1', {
      summary: '  Ship the revised workflow  ',
    })
    expect(applied.data?.summary).toBe(preview.data?.summary)
    expect(repository.updateGoal).toHaveBeenCalledOnce()
  })

  it('rejects inaccessible or missing Goals in dry run before attempting a write', async () => {
    repository.retrieveGoal.mockResolvedValue(null)
    const preview = await service.updateGoal('org_1', 'unknown', { summary: 'Hidden Goal' }, { dryRun: true })
    expect(preview.error?.code).toBe('projects/goal-not-found')
    expect(repository.updateGoal).not.toHaveBeenCalled()
  })

  it('prevents a second organization from retrieving or updating another organization goal', async () => {
    const otherTenant = {
      id: 'prjten_2',
      organizationId: 'org_2',
      presetKey: 'software-development',
    }
    tenants.resolveTenant.mockImplementation(async (orgId: string) =>
      orgId === 'org_2' ? otherTenant : tenant
    )
    repository.retrieveGoal.mockImplementation(async (tenantId, id) =>
      tenantId === tenant.id && id === 'ms_1'
        ? { ...goalRow, summary: 'Org 1 summary' }
        : null
    )

    const retrieved = await service.retrieveGoal('org_2', 'ms_1')
    expect(retrieved.data).toBeNull()
    expect(retrieved.error?.code).toBe('projects/goal-not-found')

    const updated = await service.updateGoal('org_2', 'ms_1', {
      summary: 'Unauthorized edit',
    })
    expect(updated.data).toBeNull()
    expect(updated.error?.code).toBe('projects/goal-not-found')
    expect(repository.updateGoal).not.toHaveBeenCalled()
  })

  it('reports goal-not-found for an unknown id', async () => {
    const result = await service.retrieveGoal('org_1', 'ms_missing')

    expect(result.error?.code).toBe('projects/goal-not-found')
  })

  it('retrieves a Goal by its normalized key like an Issue identifier', async () => {
    repository.retrieveGoalByKey.mockResolvedValue(goalRow)

    const result = await service.retrieveGoal('org_1', '  Product-Modules  ')

    expect(repository.retrieveGoalByKey).toHaveBeenCalledWith(
      tenant.id,
      null,
      'Product-Modules'
    )
    expect(result.error).toBeNull()
    expect(result.data?.id).toBe(goalRow.id)
  })

  it('deletes an existing goal', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)

    const result = await service.removeGoal('org_1', 'ms_1')

    expect(repository.deleteGoal).toHaveBeenCalledWith(
      tenant.id,
      project.id,
      'ms_1',
      expect.any(BigInt),
      {}
    )
    expect(result.data).toEqual({
      object: 'projects.goal',
      id: 'ms_1',
      deleted: true,
      clearedIssueCount: 0,
    })
  })

  it('refuses to delete a goal with live issues unless clearIssues is requested', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)
    repository.deleteGoal.mockResolvedValueOnce({
      status: 'has-issues',
      issueCount: 4,
    })

    const result = await service.removeGoal('org_1', 'ms_1')

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/goal-has-issues',
      httpStatus: 409,
      details: { issueCount: 4 },
    })
    expect(result.error?.message).toContain('4 live Issues')
    expect(result.error?.message).toContain('clearIssues: true')

    repository.deleteGoal.mockResolvedValueOnce({
      status: 'has-issues',
      issueCount: 1,
    })
    const single = await service.removeGoal('org_1', 'ms_1')
    expect(single.error?.message).toContain('1 live Issue.')
    expect(single.error?.message).toContain('clearIssues: true')
  })

  it('clears live issues and deletes the goal when clearIssues is true', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)
    repository.deleteGoal.mockResolvedValueOnce({
      status: 'deleted',
      clearedIssueCount: 2,
    })

    const result = await service.removeGoal('org_1', 'ms_1', {
      clearIssues: true,
      actorUserId: 'usr_1',
    })

    expect(repository.deleteGoal).toHaveBeenCalledWith(
      tenant.id,
      project.id,
      'ms_1',
      expect.any(BigInt),
      { clearIssues: true, actorUserId: 'usr_1' }
    )
    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.goal',
      id: 'ms_1',
      deleted: true,
      clearedIssueCount: 2,
    })
  })

  it('returns goal-not-found when the goal is already deleted or belongs to another tenant', async () => {
    repository.retrieveGoal.mockResolvedValue(null)
    const missing = await service.removeGoal('org_1', 'ms_deleted')
    expect(missing.error?.code).toBe('projects/goal-not-found')

    repository.retrieveGoal.mockResolvedValueOnce(goalRow)
    repository.deleteGoal.mockResolvedValueOnce({ status: 'not-found' })
    const concurrent = await service.removeGoal('org_1', 'ms_1')
    expect(concurrent.error?.code).toBe('projects/goal-not-found')
  })

  it('never treats an unknown or undefined deleteGoal repository outcome as success', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)
    repository.deleteGoal.mockResolvedValueOnce(undefined)
    await expect(service.removeGoal('org_1', 'ms_1')).rejects.toThrow()

    repository.deleteGoal.mockResolvedValueOnce({ status: 'unexpected' })
    await expect(service.removeGoal('org_1', 'ms_1')).rejects.toThrow(
      /Unexpected deleteGoal repository outcome/
    )
  })
})

describe('custom fields', () => {
  it('mints a cf_ id for a new field', async () => {
    const result = await service.createCustomField('org_1', {
      key: 'impact',
      label: 'Impact',
      fieldType: 'number',
    })

    expect(result.data?.id.startsWith('cf_')).toBe(true)
  })

  it('rejects a duplicate field key', async () => {
    repository.retrieveCustomFieldByKey.mockResolvedValue(fieldRow)

    const result = await service.createCustomField('org_1', {
      key: 'severity',
      label: 'Severity',
      fieldType: 'select',
    })

    expect(result.error?.code).toBe('projects/custom-field-key-taken')
  })

  it('reports custom-field-not-found for an unknown id', async () => {
    const result = await service.retrieveCustomField('org_1', 'cf_missing')

    expect(result.error?.code).toBe('projects/custom-field-not-found')
  })

  it('deletes an existing field', async () => {
    repository.retrieveCustomField.mockResolvedValue(fieldRow)

    const result = await service.removeCustomField('org_1', 'cf_1')

    expect(repository.archiveCustomField).toHaveBeenCalled()
    expect(result.data?.deleted).toBe(true)
  })
})

describe('setCustomFieldValue', () => {
  beforeEach(() => {
    issues.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      deletedAt: null,
      workItemTypeId: typeRow.id,
      typeKey: typeRow.key,
    })
    repository.retrieveWorkItemType.mockResolvedValue(typeRow)
    repository.listCustomFields.mockImplementation(async () => {
      const field = await repository.retrieveCustomField('_', '_')
      return field ? [field] : []
    })
  })

  it('reports custom-field-not-found for an unknown field', async () => {
    const result = await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_missing',
      value: 'high',
    })

    expect(result.error?.code).toBe('projects/custom-field-not-found')
  })

  it('stores a select value in the select column', async () => {
    repository.retrieveCustomField.mockResolvedValue(fieldRow)

    const result = await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_1',
      value: 'high',
    })

    expect(repository.upsertCustomFieldValue).toHaveBeenCalledWith(
      expect.objectContaining({ selectKey: 'high' }),
      undefined
    )
    expect(result.error).toBeNull()
  })

  it('rejects a select value outside the configured options', async () => {
    repository.retrieveCustomField.mockResolvedValue(fieldRow)

    const result = await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_1',
      value: 'critical',
    })

    expect(result.error?.code).toBe('projects/custom-field-option-invalid')
    expect(repository.upsertCustomFieldValue).not.toHaveBeenCalled()
  })

  it('stores an integer in the integer column for number fields', async () => {
    repository.retrieveCustomField.mockResolvedValue({
      ...fieldRow,
      fieldType: 'number',
      options: null,
    })

    const result = await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_1',
      value: 3,
    })

    expect(repository.upsertCustomFieldValue).toHaveBeenCalledWith(
      expect.objectContaining({ integerValue: 3 }),
      undefined
    )
    expect(result.error).toBeNull()
  })

  it('carries a decimal string through without float conversion', async () => {
    repository.retrieveCustomField.mockResolvedValue({
      ...fieldRow,
      fieldType: 'decimal',
      options: null,
    })

    await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_1',
      value: '3.14',
    })

    expect(repository.upsertCustomFieldValue).toHaveBeenCalledWith(
      expect.objectContaining({ decimalValue: '3.14' }),
      undefined
    )
  })

  it('rejects a malformed decimal string', async () => {
    repository.retrieveCustomField.mockResolvedValue({
      ...fieldRow,
      fieldType: 'decimal',
      options: null,
    })

    const result = await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_1',
      value: '3.14159265',
    })

    expect(result.error?.code).toBe('projects/custom-field-value-invalid')
  })

  it('stores booleans in the boolean column', async () => {
    repository.retrieveCustomField.mockResolvedValue({
      ...fieldRow,
      fieldType: 'boolean',
      options: null,
    })

    await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_1',
      value: true,
    })

    expect(repository.upsertCustomFieldValue).toHaveBeenCalledWith(
      expect.objectContaining({ booleanValue: true }),
      undefined
    )
  })

  it('stores dates as bigint seconds in the date column', async () => {
    repository.retrieveCustomField.mockResolvedValue({
      ...fieldRow,
      fieldType: 'date',
      options: null,
    })

    await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_1',
      value: 1787767200,
    })

    expect(repository.upsertCustomFieldValue).toHaveBeenCalledWith(
      expect.objectContaining({ dateValue: 1787767200n }),
      undefined
    )
  })

  it('clears the stored value for an empty input without upserting', async () => {
    repository.retrieveCustomField.mockResolvedValue({
      ...fieldRow,
      fieldType: 'text',
      options: null,
    })

    const result = await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_1',
      value: '',
    })

    expect(repository.clearCustomFieldValue).toHaveBeenCalledWith(
      tenant.id,
      'iss_1',
      'cf_1',
      undefined
    )
    expect(repository.upsertCustomFieldValue).not.toHaveBeenCalled()
    expect(result.data).toBeNull()
    expect(result.error).toBeNull()
  })

  it('rejects a mistyped value for the field kind', async () => {
    repository.retrieveCustomField.mockResolvedValue({
      ...fieldRow,
      fieldType: 'number',
      options: null,
    })

    const result = await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_1',
      value: 'high',
    })

    expect(result.error?.code).toBe('projects/custom-field-value-invalid')
  })

  it('reports issue-not-found for a deleted issue', async () => {
    repository.retrieveCustomField.mockResolvedValue(fieldRow)
    issues.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: 1n })

    const result = await service.setCustomFieldValue('org_1', 'CONSOLE-12', {
      fieldId: 'cf_1',
      value: 'high',
    })

    expect(result.error?.code).toBe('projects/issue-not-found')
  })
})

describe('validateCustomFieldValues', () => {
  it('accepts a batch of valid values', async () => {
    repository.retrieveCustomField.mockResolvedValue({
      ...fieldRow,
      fieldType: 'text',
      options: null,
    })

    const result = await service.validateCustomFieldValues('prjten_1', [
      { fieldId: 'cf_1', value: 'note' },
    ])

    expect(result.error).toBeNull()
  })

  it('rejects a batch naming an unknown field', async () => {
    repository.retrieveCustomField.mockResolvedValue(null)

    const result = await service.validateCustomFieldValues('prjten_1', [
      { fieldId: 'cf_missing', value: 'note' },
    ])

    expect(result.error?.code).toBe('projects/custom-field-not-found')
  })
})

describe('validateIssueCustomFieldValues', () => {
  it('rejects creation when an applicable required field is missing', async () => {
    repository.listCustomFields.mockResolvedValue([
      { ...fieldRow, required: true, fieldType: 'text', options: null },
    ])

    const result = await service.validateIssueCustomFieldValues(
      tenant.id,
      typeRow.id,
      []
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/required-custom-field-missing')
    expect(result.error?.param).toBe(fieldRow.key)
  })

  it('rejects a value for a field scoped to a different work item type', async () => {
    repository.listCustomFields.mockResolvedValue([
      {
        ...fieldRow,
        types: [{ typeId: 'wit_bug_1' }],
      },
    ])

    const result = await service.validateIssueCustomFieldValues(
      tenant.id,
      typeRow.id,
      [{ fieldId: fieldRow.id, value: 'high' }]
    )

    expect(result.error?.code).toBe('projects/invalid-request')
  })

  it('keeps an existing required value valid when an update omits it', async () => {
    repository.listCustomFields.mockResolvedValue([
      { ...fieldRow, required: true, fieldType: 'text', options: null },
    ])
    repository.listCustomFieldValues.mockResolvedValue([
      { fieldId: fieldRow.id },
    ])

    const result = await service.validateIssueCustomFieldValues(
      tenant.id,
      typeRow.id,
      [],
      'iss_1'
    )

    expect(result.error).toBeNull()
  })
})

describe('getIssueStructure', () => {
  it('resolves state, type, goal, and values by id', async () => {
    repository.retrieveWorkflowState.mockResolvedValue(stateRow)
    repository.retrieveWorkItemType.mockResolvedValue(typeRow)
    repository.retrieveGoal.mockResolvedValue(goalRow)
    repository.listCustomFieldValues.mockResolvedValue([])

    const structure = await service.getIssueStructure(tenant.id, {
      status: 'todo',
      workflowStateId: 'wfs_todo_1',
      typeKey: 'task',
      workItemTypeId: 'wit_task_1',
      goalId: 'ms_1',
      id: 'iss_1',
    })

    expect(structure.state?.key).toBe('todo')
    expect(structure.type?.key).toBe('task')
    expect(structure.goal?.key).toBe('v1')
    expect(structure.customFields).toEqual([])
  })

  it('falls back to status and type keys when ids are absent', async () => {
    repository.retrieveWorkflowStateByKey.mockResolvedValue(stateRow)
    repository.retrieveWorkItemTypeByKey.mockResolvedValue(typeRow)
    repository.listCustomFieldValues.mockResolvedValue([])

    const structure = await service.getIssueStructure(tenant.id, {
      status: 'todo',
      workflowStateId: null,
      typeKey: 'task',
      workItemTypeId: null,
      goalId: null,
      id: 'iss_1',
    })

    expect(repository.retrieveWorkflowStateByKey).toHaveBeenCalledWith(
      tenant.id,
      'todo'
    )
    expect(structure.goal).toBeNull()
  })
})

describe('presets', () => {
  it('lists the three catalog presets', () => {
    const presets = service.listPresets()

    expect(presets.map((preset) => preset.key)).toEqual([
      'software-development',
      'business-operations',
      'general',
    ])
  })

  it('reports preset-not-found for an unknown key', async () => {
    const result = await service.applyPreset('org_1', 'marketing')

    expect(result.error?.code).toBe('projects/preset-not-found')
    expect(repository.seedPreset).not.toHaveBeenCalled()
  })

  it('seeds missing rows and records the preset key on apply', async () => {
    const result = await service.applyPreset('org_1', 'general')

    expect(result.error).toBeNull()
    expect(repository.seedPreset).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({
        key: 'general',
        workItemTypes: expect.any(Array),
        workflowStates: expect.any(Array),
        customFields: expect.any(Array),
      })
    )
    expect(tenants.setPresetKey).toHaveBeenCalledWith(tenant.id, 'general')
  })
})
