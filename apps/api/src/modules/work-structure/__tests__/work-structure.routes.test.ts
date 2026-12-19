import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'

const {
  layoutsRepo,
  projectCustomFieldsRepo,
  repository,
  tenants,
  projects,
  issues,
  goalDetailsRepo,
  goalListRepo,
  moduleState,
  entitlements,
  taskListsRepo,
  cyclesRepo,
  automation,
  goalPlanning,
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
    reorderWorkflowStates: vi.fn(),
    updateDefaultWorkflowState: vi.fn(),
    archiveWorkflowState: vi.fn(),
    countActiveWorkflowStates: vi.fn(),
    countIssuesForWorkflowState: vi.fn(),
    listGoals: vi.fn(),
    retrieveGoal: vi.fn(),
    retrieveGoalByKey: vi.fn(),
    lockGoalHierarchy: vi.fn(),
    hasChildGoals: vi.fn(),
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
    transaction: vi.fn(),
  },
  automation: {
      appendOutboxEvent: vi.fn(),
      filterEnabledRecipients: async (_t: string, _k: string, ids: readonly string[]) => [...ids],
      isNotificationEnabled: async () => true,
    },
  goalPlanning: {
    retrieveGoalPlanning: vi.fn(),
    createGoalSection: vi.fn(),
    updateGoalSection: vi.fn(),
    deleteGoalSection: vi.fn(),
    createGoalCriterion: vi.fn(),
    updateGoalCriterion: vi.fn(),
    deleteGoalCriterion: vi.fn(),
    createGoalDependency: vi.fn(),
    deleteGoalDependency: vi.fn(),
  },
  tenants: { resolveTenant: vi.fn(), setPresetKey: vi.fn() },
  projects: { resolveProject: vi.fn() },
  issues: { resolveIssue: vi.fn() },
  // Goal detail/list repositories connect to the DB
  // pool at module-eval time via `work-structure.routes.ts`. Mock them here
  // so importing the router does not require `PROJECTS_DATABASE_URL`.
  goalDetailsRepo: {
    goalProgress: vi.fn(),
    listGoalComments: vi.fn(),
    retrieveGoalComment: vi.fn(),
    createGoalComment: vi.fn(),
    updateGoalComment: vi.fn(),
    deleteGoalComment: vi.fn(),
    listGoalEvents: vi.fn(),
    createGoalEvent: vi.fn(),
    listGoalCustomFields: vi.fn(),
    retrieveGoalCustomField: vi.fn(),
    retrieveGoalCustomFieldByKey: vi.fn(),
    createGoalCustomField: vi.fn(),
    updateGoalCustomField: vi.fn(),
    archiveGoalCustomField: vi.fn(),
    listGoalCustomFieldValues: vi.fn(),
    upsertGoalCustomFieldValue: vi.fn(),
    clearGoalCustomFieldValue: vi.fn(),
  },
  goalListRepo: { listOrganizationGoals: vi.fn() },
  moduleState: { effectiveModules: vi.fn() },
  entitlements: { resolveModules: vi.fn() },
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
vi.mock('../../automation/index.js', () => automation)
vi.mock('../../tenants/index.js', () => tenants)
vi.mock('../../projects/index.js', () => projects)
vi.mock('../../issues/index.js', () => issues)
vi.mock('../goal-details.repository.js', () => goalDetailsRepo)
vi.mock('../goal-list.repository.js', () => goalListRepo)
vi.mock('../../module-state/module-state.service.js', () => moduleState)
vi.mock('../../platform/module-entitlements.js', () => ({
  resolveModuleEntitlements: entitlements.resolveModules,
}))
vi.mock('../task-lists.repository.js', () => taskListsRepo)
vi.mock('../cycles.repository.js', () => cyclesRepo)
vi.mock('../goal-planning.service.js', () => goalPlanning)

vi.mock('../../layouts/layouts.repository.js', () => layoutsRepo)
vi.mock(
  '../../custom-fields/project-custom-fields.repository.js',
  () => projectCustomFieldsRepo
)
const { createWorkStructureRouter, createCustomFieldValuesRouter } =
  await import('../work-structure.routes.js')

const SECOND = 1787767200n

const tenant = { id: 'prjten_1', organizationId: 'org_1' }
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
  isDefault: false,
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
  options: [{ key: 'high', label: 'High' }],
  required: false,
  description: null,
  position: 0,
  archivedAt: null,
  createdAt: SECOND,
  updatedAt: SECOND,
  types: [],
}

async function requestJson(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
) {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createWorkStructureRouter())
  app.use(
    '/v1/organizations/:organizationId/issues/:issueRef/custom-field-values',
    createCustomFieldValuesRouter()
  )
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-876-service-token': 'scoped-test-token',
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

const ORG = '/v1/organizations/org_1'

beforeEach(() => {
  layoutsRepo.listLayouts.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFields.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValues.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValuesForProjects.mockResolvedValue(
    []
  )
  vi.clearAllMocks()
  tenants.resolveTenant.mockResolvedValue(tenant)
  tenants.setPresetKey.mockResolvedValue(undefined)
  goalPlanning.retrieveGoalPlanning.mockResolvedValue({
    data: {
      object: 'projects.goal-planning',
      goalId: 'ms_1',
      sections: [],
      exitCriteria: [],
      dependencies: [],
      hasMore: { sections: false, exitCriteria: false, dependencies: false },
    },
    error: null,
  })
  goalPlanning.createGoalSection.mockResolvedValue({
    data: { object: 'projects.goal-section', id: 'msec_1' },
    error: null,
  })
  projects.resolveProject.mockResolvedValue(project)
  issues.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })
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
  repository.createDefaultWorkItemType.mockImplementation(
    async (_tenantId, data) => ({ ...typeRow, ...data, isDefault: true })
  )
  repository.updateWorkItemType.mockImplementation(async (_t, _id, patch) => ({
    ...typeRow,
    ...patch,
  }))
  repository.countIssuesForWorkItemType.mockResolvedValue(0)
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
  repository.createDefaultWorkflowState.mockImplementation(
    async (_tenantId, data) => ({ ...stateRow, ...data, isDefault: true })
  )
  repository.updateWorkflowState.mockImplementation(async (_t, _id, patch) => ({
    ...stateRow,
    ...patch,
  }))
  repository.countActiveWorkflowStates.mockResolvedValue(3)
  repository.countIssuesForWorkflowState.mockResolvedValue(0)
  repository.listGoals.mockResolvedValue([])
  goalListRepo.listOrganizationGoals.mockResolvedValue([])
  moduleState.effectiveModules.mockResolvedValue({
    data: ['goals', 'issues', 'cycles', 'projects'],
    error: null,
  })
  entitlements.resolveModules.mockResolvedValue([
    'goals',
    'issues',
    'cycles',
    'projects',
  ])
  repository.retrieveGoal.mockResolvedValue(null)
  repository.retrieveGoalByKey.mockResolvedValue(null)
  repository.hasChildGoals.mockResolvedValue(false)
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
  repository.updateGoal.mockImplementation(async (_t, _id, patch) => ({
    ...goalRow,
    ...patch,
  }))
  repository.deleteGoal.mockResolvedValue({
    status: 'deleted',
    clearedIssueCount: 0,
  })
  repository.transaction.mockImplementation(
    async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        client: {
          goal: {
            update: async (args: { where: { id: string }; data: unknown }) =>
              repository.updateGoal(
                'prjten_mock',
                args.where.id,
                args.data
              ),
          },
        },
        updateGoal: repository.updateGoal,
      })
  )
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
  repository.updateCustomField.mockImplementation(async (_t, _id, patch) => ({
    ...fieldRow,
    ...patch,
  }))
  repository.listCustomFieldValues.mockResolvedValue([])
  repository.upsertCustomFieldValue.mockImplementation(async (data) => ({
    ...data,
    field: await repository.retrieveCustomField(data.tenantId, data.fieldId),
  }))
  repository.seedMissing.mockResolvedValue(undefined)
  repository.seedPreset.mockResolvedValue(undefined)
})

describe('work-structure auth', () => {
  it('rejects a types listing without the internal key', async () => {
    const { status } = await requestJson(
      'GET',
      `${ORG}/work-item-types`,
      undefined,
      { 'x-876-service-token': 'wrong-key' }
    )

    expect(status).toBe(401)
  })

  it('rejects a type creation without the internal key', async () => {
    const { status } = await requestJson(
      'POST',
      `${ORG}/work-item-types`,
      { key: 'bug', name: 'Bug', iconKey: 'bug', color: '#dc2626' },
      { 'x-876-service-token': 'wrong-key' }
    )

    expect(status).toBe(401)
    expect(repository.createWorkItemType).not.toHaveBeenCalled()
  })

  it('rejects a preset apply without the internal key', async () => {
    const { status } = await requestJson(
      'POST',
      `${ORG}/presets/apply`,
      { key: 'general' },
      { 'x-876-service-token': 'wrong-key' }
    )

    expect(status).toBe(401)
  })
})

describe('work-item-type routes', () => {
  it('lists types as a platform list envelope', async () => {
    repository.listWorkItemTypes.mockResolvedValue([typeRow])

    const { status, body } = await requestJson('GET', `${ORG}/work-item-types`)

    expect(status).toBe(200)
    expect(body.data.object).toBe('list')
    expect(body.data.data[0]).toMatchObject({
      object: 'projects.work-item-type',
      key: 'task',
    })
    expect(body.error).toBeNull()
  })

  it('creates a type with a 201 status', async () => {
    const { status, body } = await requestJson(
      'POST',
      `${ORG}/work-item-types`,
      {
        key: 'bug',
        name: 'Bug',
        iconKey: 'bug',
        color: '#dc2626',
      }
    )

    expect(status).toBe(201)
    expect(body.data.key).toBe('bug')
    expect(body.data.id.startsWith('wit_')).toBe(true)
  })

  it('maps a duplicate key to a 409 conflict', async () => {
    repository.retrieveWorkItemTypeByKey.mockResolvedValue(typeRow)

    const { status, body } = await requestJson(
      'POST',
      `${ORG}/work-item-types`,
      {
        key: 'task',
        name: 'Task',
        iconKey: 'check-square',
        color: '#2563eb',
      }
    )

    expect(status).toBe(409)
    expect(body.data).toBeNull()
    expect(body.error.code).toBe('projects/work-item-type-key-taken')
  })

  it('retrieves a type by id', async () => {
    repository.retrieveWorkItemType.mockResolvedValue(typeRow)

    const { status, body } = await requestJson(
      'GET',
      `${ORG}/work-item-types/wit_task_1`
    )

    expect(status).toBe(200)
    expect(body.data.id).toBe('wit_task_1')
  })

  it('maps an unknown type id to a 404', async () => {
    const { status, body } = await requestJson(
      'GET',
      `${ORG}/work-item-types/wit_missing`
    )

    expect(status).toBe(404)
    expect(body.error.code).toBe('projects/work-item-type-not-found')
  })

  it('updates a type name', async () => {
    repository.retrieveWorkItemType.mockResolvedValue(typeRow)

    const { status, body } = await requestJson(
      'PATCH',
      `${ORG}/work-item-types/wit_task_1`,
      { name: 'Chore' }
    )

    expect(status).toBe(200)
    expect(body.data.name).toBe('Chore')
  })

  it('deletes an unused type', async () => {
    repository.retrieveWorkItemType.mockResolvedValue({
      ...typeRow,
      isDefault: false,
    })

    const { status, body } = await requestJson(
      'DELETE',
      `${ORG}/work-item-types/wit_task_1`
    )

    expect(status).toBe(200)
    expect(body.data).toEqual({
      object: 'projects.work-item-type',
      id: 'wit_task_1',
      deleted: true,
    })
  })

  it('maps an in-use type delete to a 409 conflict', async () => {
    repository.retrieveWorkItemType.mockResolvedValue({
      ...typeRow,
      isDefault: false,
    })
    repository.countIssuesForWorkItemType.mockResolvedValue(1)

    const { status, body } = await requestJson(
      'DELETE',
      `${ORG}/work-item-types/wit_task_1`
    )

    expect(status).toBe(409)
    expect(body.error.code).toBe('projects/work-item-type-in-use')
  })
})

describe('workflow-state routes', () => {
  it('returns the ordered list from the existing workspace workflow owner', async () => {
    repository.reorderWorkflowStates.mockResolvedValueOnce([])
    const { status, body } = await requestJson(
      'POST',
      `${ORG}/workflow-states/reorder`,
      {
        stateIds: ['wfs_todo_1', 'wfs_done_1'],
      }
    )
    expect(status).toBe(200)
    expect(body.data.data).toEqual([])
    expect(repository.reorderWorkflowStates).toHaveBeenCalledWith(
      expect.any(String),
      ['wfs_todo_1', 'wfs_done_1'],
      expect.any(Array),
      expect.any(BigInt)
    )
  })

  it('rejects duplicates and filters a stale or foreign order through the owning service', async () => {
    expect(
      (
        await requestJson('POST', `${ORG}/workflow-states/reorder`, {
          stateIds: ['wfs_todo_1', 'wfs_todo_1'],
        })
      ).status
    ).toBe(400)
    expect(repository.reorderWorkflowStates).not.toHaveBeenCalled()
    repository.reorderWorkflowStates.mockResolvedValueOnce(null)
    const conflict = await requestJson(
      'POST',
      `${ORG}/workflow-states/reorder`,
      {
        stateIds: ['foreign'],
      }
    )
    expect(conflict.status).toBe(409)
    expect(conflict.body.error.code).toBe(
      'projects/workflow-state-order-conflict'
    )
  })

  it('lists states with their categories', async () => {
    repository.listWorkflowStates.mockResolvedValue([stateRow])

    const { status, body } = await requestJson('GET', `${ORG}/workflow-states`)

    expect(status).toBe(200)
    expect(body.data.data[0]).toMatchObject({
      object: 'projects.workflow-state',
      category: 'unstarted',
    })
  })

  it('lists the visible states with Team names for scope=visible', async () => {
    repository.listAllWorkflowStates.mockResolvedValue({
      states: [{ ...stateRow, teamId: 'team_1' }],
      teams: [{ id: 'team_1', name: 'Alpha' }],
    })

    const { status, body } = await requestJson(
      'GET',
      `${ORG}/workflow-states?scope=visible`
    )

    expect(status).toBe(200)
    expect(body.data.data[0].team).toEqual({ id: 'team_1', name: 'Alpha' })
  })

  it('creates a state with a 201 status', async () => {
    const { status, body } = await requestJson(
      'POST',
      `${ORG}/workflow-states`,
      {
        key: 'in-review',
        name: 'In review',
        category: 'started',
        color: '#d97706',
      }
    )

    expect(status).toBe(201)
    expect(body.data.id.startsWith('wfs_')).toBe(true)
  })

  it('maps a duplicate state key to a 409 conflict', async () => {
    repository.retrieveWorkflowStateByKey.mockResolvedValue(stateRow)

    const { status, body } = await requestJson(
      'POST',
      `${ORG}/workflow-states`,
      {
        key: 'todo',
        name: 'To do',
        category: 'unstarted',
        color: '#64748b',
      }
    )

    expect(status).toBe(409)
    expect(body.error.code).toBe('projects/workflow-state-key-taken')
  })

  it('maps an unknown state id to a 404', async () => {
    const { status, body } = await requestJson(
      'GET',
      `${ORG}/workflow-states/wfs_missing`
    )

    expect(status).toBe(404)
    expect(body.error.code).toBe('projects/workflow-state-not-found')
  })

  it('protects the default state from deletion', async () => {
    repository.retrieveWorkflowState.mockResolvedValue({
      ...stateRow,
      isDefault: true,
    })

    const { status, body } = await requestJson(
      'DELETE',
      `${ORG}/workflow-states/wfs_todo_1`
    )

    expect(status).toBe(409)
    expect(body.error.code).toBe('projects/default-workflow-state-required')
  })

  it('deletes a replaceable state', async () => {
    repository.retrieveWorkflowState.mockResolvedValue(stateRow)

    const { status, body } = await requestJson(
      'DELETE',
      `${ORG}/workflow-states/wfs_todo_1`
    )

    expect(status).toBe(200)
    expect(body.data.deleted).toBe(true)
  })
})

describe('goal routes', () => {
  it('publishes the next cursor for an organization Goal page', async () => {
    goalListRepo.listOrganizationGoals.mockResolvedValue([
      goalRow,
      { ...goalRow, id: 'ms_2', key: 'v2', name: 'Version 2' },
    ])

    const { status, body } = await requestJson(
      'GET',
      `${ORG}/goals/all?projectId=${project.id}&limit=1`
    )

    expect(status).toBe(200)
    expect(body.data).toMatchObject({
      has_more: true,
      next_cursor: goalRow.id,
    })
    expect(goalListRepo.listOrganizationGoals).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ projectId: project.id, limit: 1 })
    )
  })

  it('lists goals for the requested project', async () => {
    repository.listGoals.mockResolvedValue([goalRow])

    const { status, body } = await requestJson(
      'GET',
      `${ORG}/goals?projectId=prj_1`
    )

    expect(status).toBe(200)
    expect(body.data.data[0]).toMatchObject({
      object: 'projects.goal',
      key: 'v1',
    })
  })

  it('creates a goal with a 201 status', async () => {
    const { status, body } = await requestJson('POST', `${ORG}/goals`, {
      projectId: 'prj_1',
      key: 'v2',
      name: 'Version 2',
    })

    expect(status).toBe(201)
    expect(body.data.id.startsWith('ms_')).toBe(true)
    expect(body.data.parentGoalId).toBeNull()
  })

  it('creates a child Goal under a top-level Goal in the same project', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)

    const { status, body } = await requestJson('POST', `${ORG}/goals`, {
      projectId: project.id,
      key: 'child',
      name: 'Child Goal',
      parentGoalId: goalRow.id,
    })

    expect(status).toBe(201)
    expect(body.data.parentGoalId).toBe(goalRow.id)
    expect(repository.lockGoalHierarchy).toHaveBeenCalledWith(expect.anything(), project.id)
    expect(repository.retrieveGoal).toHaveBeenCalledWith(tenant.id, goalRow.id, expect.anything())
  })

  it.each([
    ['missing or inaccessible', null],
    ['in another project', { ...goalRow, projectId: 'prj_other' }],
    ['already a child', { ...goalRow, parentGoalId: 'ms_top' }],
  ])('rejects a parent Goal that is %s', async (_label, parent) => {
    repository.retrieveGoal.mockResolvedValue(parent)

    const { status, body } = await requestJson('POST', `${ORG}/goals`, {
      projectId: project.id,
      key: 'child',
      name: 'Child Goal',
      parentGoalId: goalRow.id,
    })

    expect(status).toBe(400)
    expect(body.error.code).toBe('projects/invalid-parent-goal')
    expect(repository.createGoal).not.toHaveBeenCalled()
  })

  it('reparents a leaf and clears a parent with null', async () => {
    const parent = { ...goalRow, id: 'ms_parent' }
    repository.retrieveGoal.mockImplementation(async (_tenantId, id) =>
      id === parent.id ? parent : goalRow
    )
    goalDetailsRepo.listGoalCustomFieldValues.mockResolvedValue([])

    for (const parentGoalId of [parent.id, null]) {
      const { status, body } = await requestJson('PATCH', `${ORG}/goals/${goalRow.id}`, {
        parentGoalId,
        summary: '  A plain-language summary  ',
      })

      expect(status).toBe(200)
      expect(body.data).toMatchObject({ parentGoalId, summary: 'A plain-language summary' })
    }
  })

  it('clones a goal with its summary preserved', async () => {
    const storedGoals = new Map<string, Record<string, unknown>>([
      [
        goalRow.id,
        {
          ...goalRow,
          summary: 'Ship the first release to pilot customers',
          description: 'Full rollout details',
        },
      ],
    ])
    repository.retrieveGoal.mockImplementation(async (tenantId, id) => {
      const match = storedGoals.get(id)
      return match && match.tenantId === tenantId ? match : null
    })
    repository.createGoal.mockImplementation(async (data) => {
      const created = {
        description: null,
        summary: null,
        ownerUserId: null,
        status: 'open',
        startDate: null,
        targetDate: null,
        completedAt: null,
        position: 0,
        deletedAt: null,
        ...data,
      }
      storedGoals.set(created.id, created)
      return created
    })
    repository.updateGoal.mockImplementation(async (tenantId, id, patch) => {
      const existing = storedGoals.get(id)
      const updated = { ...(existing ?? goalRow), ...patch, tenantId }
      storedGoals.set(id, updated)
      return updated
    })
    goalDetailsRepo.listGoalCustomFieldValues.mockResolvedValue([])

    const { status, body } = await requestJson(
      'POST',
      `${ORG}/goals/${goalRow.id}/clone`,
      { key: 'v2', name: 'Version 2' }
    )

    expect(status).toBe(201)
    expect(repository.createGoal).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'v2',
        name: 'Version 2',
        summary: 'Ship the first release to pilot customers',
        description: 'Full rollout details',
      })
    )
    expect(body.data).toMatchObject({
      key: 'v2',
      name: 'Version 2',
      summary: 'Ship the first release to pilot customers',
    })
  })

  it('prevents a second organization from reading, updating, or cloning another organization goal', async () => {
    const otherTenant = { id: 'prjten_2', organizationId: 'org_2' }
    tenants.resolveTenant.mockImplementation(async (orgId: string) =>
      orgId === 'org_2' ? otherTenant : tenant
    )
    repository.retrieveGoal.mockImplementation(async (tenantId, id) =>
      tenantId === tenant.id && id === goalRow.id
        ? { ...goalRow, summary: 'Org 1 private summary' }
        : null
    )

    const readRes = await requestJson(
      'GET',
      `/v1/organizations/org_2/goals/${goalRow.id}`
    )
    expect(readRes.status).toBe(404)
    expect(readRes.body.error.code).toBe('projects/goal-not-found')

    const patchRes = await requestJson(
      'PATCH',
      `/v1/organizations/org_2/goals/${goalRow.id}`,
      { summary: 'Tampered summary' }
    )
    expect(patchRes.status).toBe(404)
    expect(patchRes.body.error.code).toBe('projects/goal-not-found')

    const cloneRes = await requestJson(
      'POST',
      `/v1/organizations/org_2/goals/${goalRow.id}/clone`,
      { key: 'stolen', name: 'Stolen' }
    )
    expect(cloneRes.status).toBe(404)
    expect(cloneRes.body.error.code).toBe('projects/goal-not-found')
    expect(repository.updateGoal).not.toHaveBeenCalled()
    expect(repository.createGoal).not.toHaveBeenCalled()
  })

  it.each([['itself', goalRow.id], ['another Goal while it has children', 'ms_parent']])(
    'rejects assigning a Goal to %s',
    async (_label, parentGoalId) => {
      repository.retrieveGoal.mockImplementation(async (_tenantId, id) => ({ ...goalRow, id }))
      repository.hasChildGoals.mockResolvedValue(true)
      goalDetailsRepo.listGoalCustomFieldValues.mockResolvedValue([])

      const { status, body } = await requestJson('PATCH', `${ORG}/goals/${goalRow.id}`, { parentGoalId })

      expect(status).toBe(400)
      expect(body.error.code).toBe('projects/invalid-parent-goal')
      expect(repository.updateGoal).not.toHaveBeenCalled()
    }
  )

  it('rolls up Issue counts and reports the progress of each child Goal', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)
    const child = { id: 'ms_child', key: 'child', name: 'Child Goal', status: 'open' }
    const empty = { id: 'ms_empty', key: 'empty', name: 'Empty Goal', status: 'open' }
    goalDetailsRepo.goalProgress.mockResolvedValue([
      { ...goalRow, issueCount: 2, completedIssueCount: 2 },
      { ...child, issueCount: 5, completedIssueCount: 1 },
      { ...empty, issueCount: 0, completedIssueCount: 0 },
    ])

    const { status, body } = await requestJson('GET', `${ORG}/goals/${goalRow.id}/summary`)

    expect(status).toBe(200)
    expect(goalDetailsRepo.goalProgress).toHaveBeenCalledWith(tenant.id, project.id, goalRow.id)
    expect(body.data).toEqual({
      object: 'projects.goal-summary',
      goalId: goalRow.id,
      parentGoalId: null,
      issueCount: 7,
      completedIssueCount: 3,
      progressPercent: 43,
      childGoals: [
        { ...child, progress: { issueCount: 5, completedIssueCount: 1, progressPercent: 20 } },
        { ...empty, progress: { issueCount: 0, completedIssueCount: 0, progressPercent: 0 } },
      ],
    })
  })

  it('maps a duplicate goal key to a 409 conflict', async () => {
    repository.retrieveGoalByKey.mockResolvedValue(goalRow)

    const { status, body } = await requestJson('POST', `${ORG}/goals`, {
      projectId: 'prj_1',
      key: 'v1',
      name: 'Version 1 again',
    })

    expect(status).toBe(409)
    expect(body.error.code).toBe('projects/goal-key-taken')
  })

  it('maps an unknown goal id to a 404', async () => {
    const { status, body } = await requestJson(
      'GET',
      `${ORG}/goals/ms_missing`
    )

    expect(status).toBe(404)
    expect(body.error.code).toBe('projects/goal-not-found')
  })

  it('reads a Goal by its normalized key', async () => {
    repository.retrieveGoalByKey.mockResolvedValue({
      ...goalRow,
      key: 'product-modules-and-navigation',
    })

    const { status, body } = await requestJson(
      'GET',
      `${ORG}/goals/Product-Modules-And-Navigation`
    )

    expect(status).toBe(200)
    expect(repository.retrieveGoalByKey).toHaveBeenCalledWith(
      tenant.id,
      null,
      'Product-Modules-And-Navigation'
    )
    expect(body.data).toMatchObject({
      id: goalRow.id,
      key: 'product-modules-and-navigation',
    })
  })

  it('completes a goal with a stamped completion second', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)
    goalDetailsRepo.listGoalCustomFieldValues.mockResolvedValue([])

    const { status, body } = await requestJson(
      'PATCH',
      `${ORG}/goals/ms_1`,
      {
        status: 'completed',
      }
    )

    expect(status).toBe(200)
    expect(typeof body.data.completedAt).toBe('number')
  })

  it('deletes a goal', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)

    const { status, body } = await requestJson(
      'DELETE',
      `${ORG}/goals/ms_1`
    )

    expect(status).toBe(200)
    expect(body.data).toEqual({
      object: 'projects.goal',
      id: 'ms_1',
      deleted: true,
      clearedIssueCount: 0,
    })
  })

  it('refuses to delete a goal with live issues with 409 and issueCount', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)
    repository.deleteGoal.mockResolvedValueOnce({
      status: 'has-issues',
      issueCount: 3,
    })

    const { status, body } = await requestJson(
      'DELETE',
      `${ORG}/goals/ms_1`
    )

    expect(status).toBe(409)
    expect(body.data).toBeNull()
    expect(body.error).toMatchObject({
      code: 'projects/goal-has-issues',
      details: { issueCount: 3 },
    })
    expect(body.error.message).toContain('3')
  })

  it('clears live issues on goal delete when clearIssues=true is passed', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)
    repository.deleteGoal.mockResolvedValueOnce({
      status: 'deleted',
      clearedIssueCount: 2,
    })

    const { status, body } = await requestJson(
      'DELETE',
      `${ORG}/goals/ms_1?clearIssues=true&actorUserId=usr_1`
    )

    expect(status).toBe(200)
    expect(repository.deleteGoal).toHaveBeenCalledWith(
      tenant.id,
      project.id,
      'ms_1',
      expect.any(BigInt),
      { clearIssues: true, actorUserId: 'usr_1' }
    )
    expect(body.data).toEqual({
      object: 'projects.goal',
      id: 'ms_1',
      deleted: true,
      clearedIssueCount: 2,
    })
  })

  it('returns 404 when deleting an already-deleted or cross-tenant goal', async () => {
    repository.retrieveGoal.mockResolvedValue(null)

    const { status, body } = await requestJson(
      'DELETE',
      `${ORG}/goals/ms_other_tenant`
    )

    expect(status).toBe(404)
    expect(body.error.code).toBe('projects/goal-not-found')
  })

  it('reads delete options from the query only and ignores any request body', async () => {
    repository.retrieveGoal.mockResolvedValue(goalRow)

    const { status } = await requestJson('DELETE', `${ORG}/goals/ms_1`, {
      clearIssues: true,
      actorUserId: 'usr_spoofed',
    })

    expect(status).toBe(200)
    expect(repository.deleteGoal).toHaveBeenCalledWith(
      tenant.id,
      project.id,
      'ms_1',
      expect.any(BigInt),
      {}
    )

    const invalid = await requestJson(
      'DELETE',
      `${ORG}/goals/ms_1?clearIssues=maybe`
    )
    expect(invalid.status).toBe(400)
  })
})

describe('goal planning routes', () => {
  it('returns the bounded planning projection', async () => {
    const { status, body } = await requestJson(
      'GET',
      `${ORG}/goals/ms_1/planning`
    )

    expect(status).toBe(200)
    expect(body.data).toMatchObject({
      object: 'projects.goal-planning',
      goalId: 'ms_1',
      hasMore: { sections: false, exitCriteria: false, dependencies: false },
    })
  })

  it('validates structured sections and returns 201 on creation', async () => {
    const invalid = await requestJson(
      'POST',
      `${ORG}/goals/ms_1/sections`,
      { title: 'Missing key and body' }
    )
    expect(invalid.status).toBe(400)

    const created = await requestJson(
      'POST',
      `${ORG}/goals/ms_1/sections`,
      { key: 'goal', title: 'Goal', bodyMarkdown: 'Ship V1' }
    )
    expect(created.status).toBe(201)
    expect(created.body.data.object).toBe('projects.goal-section')
    expect(goalPlanning.createGoalSection).toHaveBeenCalledWith(
      'org_1',
      'ms_1',
      { key: 'goal', title: 'Goal', bodyMarkdown: 'Ship V1' }
    )
  })
})

describe('custom-field routes', () => {
  it('lists fields as a platform list envelope', async () => {
    repository.listCustomFields.mockResolvedValue([fieldRow])

    const { status, body } = await requestJson('GET', `${ORG}/custom-fields`)

    expect(status).toBe(200)
    expect(body.data.data[0]).toMatchObject({
      object: 'projects.custom-field',
      key: 'severity',
    })
  })

  it('creates a field with a 201 status', async () => {
    const { status, body } = await requestJson('POST', `${ORG}/custom-fields`, {
      key: 'impact',
      label: 'Impact',
      fieldType: 'number',
    })

    expect(status).toBe(201)
    expect(body.data.id.startsWith('cf_')).toBe(true)
  })

  it('maps a duplicate field key to a 409 conflict', async () => {
    repository.retrieveCustomFieldByKey.mockResolvedValue(fieldRow)

    const { status, body } = await requestJson('POST', `${ORG}/custom-fields`, {
      key: 'severity',
      label: 'Severity',
      fieldType: 'select',
      options: [{ key: 'high', label: 'High' }],
    })

    expect(status).toBe(409)
    expect(body.error.code).toBe('projects/custom-field-key-taken')
  })

  it('maps an unknown field id to a 404', async () => {
    const { status, body } = await requestJson(
      'GET',
      `${ORG}/custom-fields/cf_missing`
    )

    expect(status).toBe(404)
    expect(body.error.code).toBe('projects/custom-field-not-found')
  })

  it('deletes a field', async () => {
    repository.retrieveCustomField.mockResolvedValue(fieldRow)

    const { status, body } = await requestJson(
      'DELETE',
      `${ORG}/custom-fields/cf_1`
    )

    expect(status).toBe(200)
    expect(body.data.deleted).toBe(true)
  })
})

describe('preset routes', () => {
  it('lists the three catalog presets', async () => {
    const { status, body } = await requestJson('GET', `${ORG}/presets`)

    expect(status).toBe(200)
    expect(body.data.map((preset: { key: string }) => preset.key)).toEqual([
      'software-development',
      'business-operations',
      'general',
    ])
  })

  it('applies a preset and records it on the tenant', async () => {
    const { status, body } = await requestJson('POST', `${ORG}/presets/apply`, {
      key: 'general',
    })

    expect(status).toBe(200)
    expect(body.error).toBeNull()
    expect(repository.seedPreset).toHaveBeenCalled()
    expect(tenants.setPresetKey).toHaveBeenCalledWith(tenant.id, 'general')
  })
})

describe('custom-field-value routes', () => {
  const VALUES = `${ORG}/issues/CONSOLE-12/custom-field-values`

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

  it('lists the values stored on an issue', async () => {
    repository.listCustomFieldValues.mockResolvedValue([])

    const { status, body } = await requestJson('GET', VALUES)

    expect(status).toBe(200)
    expect(body.data.object).toBe('list')
    expect(body.data.data).toEqual([])
  })

  it('maps a deleted issue to a 404 on value listing', async () => {
    issues.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: 1n })

    const { status, body } = await requestJson('GET', VALUES)

    expect(status).toBe(404)
    expect(body.error.code).toBe('projects/issue-not-found')
  })

  it('stores a select value through PUT', async () => {
    repository.retrieveCustomField.mockResolvedValue(fieldRow)

    const { status, body } = await requestJson('PUT', VALUES, {
      fieldId: 'cf_1',
      value: 'high',
    })

    expect(status).toBe(200)
    expect(body.data.value).toBe('high')
    expect(body.data.fieldKey).toBe('severity')
  })

  it('maps an unknown field to a 404 on PUT', async () => {
    const { status, body } = await requestJson('PUT', VALUES, {
      fieldId: 'cf_missing',
      value: 'high',
    })

    expect(status).toBe(404)
    expect(body.error.code).toBe('projects/custom-field-not-found')
  })

  it('clears a value through DELETE', async () => {
    repository.retrieveCustomField.mockResolvedValue(fieldRow)

    const { status, body } = await requestJson('DELETE', `${VALUES}/cf_1`)

    expect(status).toBe(200)
    expect(body.data.deleted).toBe(true)
    expect(repository.clearCustomFieldValue).toHaveBeenCalledWith(
      tenant.id,
      'iss_1',
      'cf_1'
    )
  })
})
