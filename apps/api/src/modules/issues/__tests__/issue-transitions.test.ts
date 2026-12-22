import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  tenants,
  projects,
  labels,
  layouts,
  workflows,
  automation,
  workStructure,
  repository,
  issueLinks,
} = vi.hoisted(() => {
  const tx = {
    transactionClient: { tag: 'test-transaction-client' },
    retrieveIssueForUpdate: vi
      .fn()
      .mockImplementation(() => repository.retrieve('prjten_1', 'iss_1')),
    allocateWorkspaceIssueNumber: vi
      .fn()
      .mockResolvedValue({ projectId: null, key: 'ISS', number: 7 }),
    allocateIssueNumber: vi.fn(),
    createIssue: vi.fn(),
    createEvent: vi.fn(),
    setLabels: vi.fn(),
    updateIssue: vi.fn(),
    recordIdentifierAlias: vi.fn(),
    syncProjectIssueNumber: vi.fn(),
  }
  return {
    tenants: { resolveTenant: vi.fn() },
    projects: { resolveProject: vi.fn() },
    labels: { resolveLabel: vi.fn() },
    layouts: { enforceLayoutRules: vi.fn() },
    workflows: { checkTransition: vi.fn() },
    automation: {
      appendOutboxEvent: vi.fn(),
      filterEnabledRecipients: async (
        _t: string,
        _k: string,
        ids: readonly string[]
      ) => [...ids],
      isNotificationEnabled: async () => true,
    },
    workStructure: {
      resolveWorkItemTypeById: vi.fn(),
      resolveWorkflowStateByKey: vi.fn(),
      resolveDefaultWorkflowState: vi.fn(),
      resolveWorkItemTypeByKey: vi.fn(),
      resolveDefaultWorkItemType: vi.fn(),
      resolveGoalById: vi.fn(),
      lockLiveGoal: vi.fn(),
      resolveTaskListById: vi.fn(),
      resolveCycleById: vi.fn(),
      listWorkflowStates: vi.fn(),
      listCustomFields: vi.fn(),
      validateIssueCustomFieldValues: vi.fn(),
      setCustomFieldValuesForTenant: vi.fn(),
      pruneCustomFieldValuesForWorkItemType: vi.fn(),
      getIssueStructure: vi.fn(),
      listCustomFieldValuesForTenant: vi.fn(),
    },
    repository: {
      list: vi.fn(),
      count: vi.fn(),
      retrieve: vi.fn(),
      retrieveByIdentifier: vi.fn(),
      listEvents: vi.fn(),
      getBatchEnrichment: vi.fn(),
      listIssuesDueBetween: vi.fn(),
      transaction: vi.fn(),
      findExecutionRunContext: vi.fn(async () => null),
      isAutoAssignAgentWorkEnabled: vi.fn(async () => true),
    },
    issueLinks: { summarizeLinks: vi.fn() },
    txMock: tx,
  }
})

const stepCascade = vi.hoisted(() => ({
  cascadePhaseIssueCompleted: vi.fn(async () => 0),
  cascadeGoalStatusSafely: vi.fn(async () => undefined),
}))

vi.mock('../../delivery/delivery.status-cascade.js', () => stepCascade)
vi.mock('../../tenants/index.js', () => tenants)
vi.mock('../../projects/index.js', () => projects)
vi.mock('../../labels/index.js', () => labels)
vi.mock('../../layouts/index.js', () => layouts)
vi.mock('../../workflows/index.js', () => workflows)
vi.mock('../../automation/index.js', () => automation)
vi.mock('../../work-structure/index.js', () => workStructure)
vi.mock('../issues.repository.js', () => repository)
vi.mock('../issue-links.service.js', () => issueLinks)

const service = await import('../issues.service.js')

const tenant = {
  id: 'prjten_1',
  organizationId: 'org_1',
  triageProjectId: 'prj_1',
}

function issueRow(overrides = {}) {
  return {
    id: 'iss_1',
    tenantId: tenant.id,
    projectId: 'prj_1',
    number: 1,
    identifier: 'TST-1',
    title: 'Work',
    description: null,
    status: 'todo',
    workflowStateId: 'wfs_todo',
    typeKey: 'task',
    workItemTypeId: 'wit_1',
    goalId: null,
    taskListId: null,
    cycleId: null,
    priority: 'none',
    assigneeUserId: null,
    creatorUserId: null,
    parentIssueId: null,
    estimate: null,
    dueDate: null,
    plannedStartDate: null,
    plannedFinishDate: null,
    plannedDurationMinutes: null,
    position: 0,
    startedAt: null,
    completedAt: null,
    canceledAt: null,
    deletedAt: null,
    createdAt: 1n,
    updatedAt: 1n,
    project: { key: 'TST' },
    labels: [],
    ...overrides,
  }
}

let activeTx: Record<string, unknown>

beforeEach(() => {
  tenants.resolveTenant.mockResolvedValue(tenant)
  projects.resolveProject.mockResolvedValue({
    id: 'prj_1',
    key: 'TST',
    defaultWorkItemTypeId: 'wit_1',
  })
  labels.resolveLabel.mockImplementation(
    async (_tenantId: string, input: string) => ({
      id: input,
    })
  )
  layouts.enforceLayoutRules.mockResolvedValue({ data: null, error: null })
  workflows.checkTransition.mockResolvedValue({ data: null, error: null })
  workStructure.resolveWorkflowStateByKey.mockImplementation(
    async (_tenantId: string, key: string) => ({
      id: `wfs_${key}`,
      key,
      category:
        key === 'done'
          ? 'completed'
          : key === 'canceled'
            ? 'canceled'
            : 'default',
    })
  )
  workStructure.resolveDefaultWorkflowState.mockResolvedValue({
    id: 'wfs_todo',
    key: 'todo',
    category: 'default',
  })
  workStructure.resolveWorkItemTypeById.mockResolvedValue({
    id: 'wit_1',
    key: 'task',
    hierarchyLevel: 1,
  })
  workStructure.resolveWorkItemTypeByKey.mockResolvedValue({
    id: 'wit_1',
    key: 'task',
    hierarchyLevel: 1,
  })
  workStructure.resolveDefaultWorkItemType.mockResolvedValue({
    id: 'wit_1',
    key: 'task',
    hierarchyLevel: 1,
  })
  workStructure.resolveGoalById.mockResolvedValue(null)
  workStructure.resolveTaskListById.mockResolvedValue(null)
  workStructure.resolveCycleById.mockResolvedValue(null)
  workStructure.listCustomFields.mockResolvedValue({ data: [], error: null })
  workStructure.validateIssueCustomFieldValues.mockResolvedValue({
    error: null,
  })
  workStructure.setCustomFieldValuesForTenant.mockResolvedValue({ error: null })
  workStructure.pruneCustomFieldValuesForWorkItemType.mockResolvedValue(null)
  workStructure.getIssueStructure.mockResolvedValue({})
  workStructure.listCustomFieldValuesForTenant.mockResolvedValue([])
  repository.retrieve.mockResolvedValue(issueRow())
  repository.retrieveByIdentifier.mockResolvedValue(issueRow())
  repository.getBatchEnrichment.mockResolvedValue(
    new Map([['iss_1', { labels: [], commentCount: 0, subIssueCount: 0 }]])
  )
  issueLinks.summarizeLinks.mockResolvedValue(
    new Map([
      ['iss_1', { blocked: false, relationCount: 0, dependencyCount: 0 }],
    ])
  )
  activeTx = {
    transactionClient: { tag: 'test-transaction-client' },
    retrieveIssueForUpdate: vi
      .fn()
      .mockImplementation(() => repository.retrieve('prjten_1', 'iss_1')),
    allocateWorkspaceIssueNumber: vi
      .fn()
      .mockResolvedValue({ projectId: null, key: 'ISS', number: 7 }),
    allocateIssueNumber: vi
      .fn()
      .mockResolvedValue({ projectId: 'prj_1', key: 'TST', number: 7 }),
    createIssue: vi
      .fn()
      .mockImplementation(async (params: Record<string, unknown>) =>
        issueRow({ ...params, id: 'iss_1' })
      ),
    createEvent: vi.fn().mockResolvedValue({}),
    setLabels: vi.fn().mockResolvedValue(undefined),
    updateIssue: vi
      .fn()
      .mockImplementation(async (id: string, params: Record<string, unknown>) =>
        issueRow({ id, ...params })
      ),
    recordIdentifierAlias: vi.fn().mockResolvedValue(undefined),
    syncProjectIssueNumber: vi.fn().mockResolvedValue(undefined),
  }
  repository.transaction.mockImplementation(
    async (callback: (tx: unknown) => Promise<unknown>) => callback(activeTx)
  )
})

describe('issue create outbox', () => {
  it('appends work-item.created inside the same transaction', async () => {
    const result = await service.create('org_1', { title: 'New' })

    expect(result.error).toBeNull()
    expect(automation.appendOutboxEvent).toHaveBeenCalledWith(
      activeTx.transactionClient,
      expect.objectContaining({
        tenantId: tenant.id,
        type: 'work-item.created',
        subjectType: 'work-item',
        subjectId: 'iss_1',
      })
    )
    const payload = (
      automation.appendOutboxEvent as unknown as {
        mock: {
          calls: Array<[unknown, Record<string, Record<string, unknown>>]>
        }
      }
    ).mock.calls[0][1].payload as Record<string, unknown>
    expect(payload.organizationId).toBe('org_1')
  })

  it('carries the automation actor and causation depth forward', async () => {
    await service.create(
      'org_1',
      { title: 'New' },
      {
        automationRuleId: 'arl_1',
        causationDepth: 2,
      }
    )

    const createEvent = activeTx.createEvent as unknown as {
      mock: { calls: Array<{ 0: Record<string, unknown> }> }
    }
    expect(createEvent.mock.calls[0][0]).toMatchObject({
      actorUserId: null,
      actorType: 'system',
      actorId: 'automation:arl_1',
    })
    expect(automation.appendOutboxEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ causationDepth: 2 })
    )
  })

  it('writes no outbox row when the transaction rolls back', async () => {
    repository.transaction.mockRejectedValue(new Error('db down'))

    await expect(service.create('org_1', { title: 'New' })).rejects.toThrow(
      'db down'
    )
    expect(automation.appendOutboxEvent).not.toHaveBeenCalled()
  })
})

describe('issue state-change transitions', () => {
  it('checks the blueprint on status change with layout values, comment, and permissions', async () => {
    const result = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress', comment: 'starting now' },
      { permissions: ['issues.edit', 'issues:ship'] }
    )

    expect(result.error).toBeNull()
    expect(workflows.checkTransition).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: tenant.id,
        workItemTypeId: 'wit_1',
        fromStateKey: 'todo',
        toStateKey: 'in-progress',
        comment: 'starting now',
        permissions: ['issues.edit', 'issues:ship'],
      })
    )
    const fieldValues = (
      workflows.checkTransition as unknown as {
        mock: { calls: Array<{ 0: Record<string, Record<string, unknown>> }> }
      }
    ).mock.calls[0][0].fieldValues as Record<string, unknown>
    expect(fieldValues.state).toBe('in-progress')
    expect(fieldValues.title).toBe('Work')
  })

  it('appends updated and state-changed events in the same transaction', async () => {
    await service.update('org_1', 'iss_1', { status: 'in-progress' })

    expect(automation.appendOutboxEvent).toHaveBeenCalledWith(
      activeTx.transactionClient,
      expect.objectContaining({ type: 'work-item.updated' })
    )
    expect(automation.appendOutboxEvent).toHaveBeenCalledWith(
      activeTx.transactionClient,
      expect.objectContaining({
        type: 'work-item.state-changed',
        subjectId: 'iss_1',
      })
    )
  })

  it('completes phase steps inside the transaction that closes the Issue', async () => {
    stepCascade.cascadePhaseIssueCompleted.mockClear()

    await service.update(
      'org_1',
      'iss_1',
      { status: 'done' },
      { skipDependencyOrder: true }
    )

    expect(stepCascade.cascadePhaseIssueCompleted).toHaveBeenCalledWith(
      tenant.id,
      'iss_1',
      activeTx.transactionClient
    )
  })

  it.each(['in-progress', 'canceled'])(
    'leaves phase steps alone when the Issue moves to %s',
    async (status) => {
      stepCascade.cascadePhaseIssueCompleted.mockClear()

      await service.update(
        'org_1',
        'iss_1',
        { status },
        { skipDependencyOrder: true }
      )

      expect(stepCascade.cascadePhaseIssueCompleted).not.toHaveBeenCalled()
    }
  )

  it('aborts the mutation when the transition is not allowed', async () => {
    workflows.checkTransition.mockResolvedValue({
      data: null,
      error: { code: 'projects/transition-not-allowed' },
    })

    const result = await service.update('org_1', 'iss_1', {
      status: 'done',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/transition-not-allowed')
    expect(activeTx.updateIssue).not.toHaveBeenCalled()
  })

  it('surfaces unmet transition requirements', async () => {
    workflows.checkTransition.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/transition-requirements-unmet',
        param: 'assignee,comment',
      },
    })

    const result = await service.update('org_1', 'iss_1', {
      status: 'in-progress',
    })

    expect(result.error?.code).toBe('projects/transition-requirements-unmet')
    expect(activeTx.updateIssue).not.toHaveBeenCalled()
  })

  it('skips the blueprint check when the status does not change', async () => {
    const result = await service.update('org_1', 'iss_1', { title: 'Renamed' })

    expect(result.error).toBeNull()
    expect(workflows.checkTransition).not.toHaveBeenCalled()
    // One internal event for property rules, one public update.
    expect(
      automation.appendOutboxEvent.mock.calls.map((call) => call[1].type)
    ).toEqual(['work-item.property-changed', 'work-item.updated'])
  })
})

describe('standing no-Issue bucket (PROJ-261)', () => {
  const bucket = () =>
    issueRow({ creatorActorId: 'agent-sessions:standing', goalId: null })

  it('refuses a Goal on the bucket', async () => {
    repository.retrieve.mockResolvedValue(bucket())
    const result = await service.update('org_1', 'iss_1', { goalId: 'ms_1' })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(activeTx.updateIssue).not.toHaveBeenCalled()
  })

  it('refuses a status change on the bucket', async () => {
    repository.retrieve.mockResolvedValue(bucket())
    const result = await service.update('org_1', 'iss_1', {
      status: 'in-review',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(activeTx.updateIssue).not.toHaveBeenCalled()
  })

  it('leaves the bucket where it is when delivery starts or finishes work', async () => {
    const deliveryTx = {
      ...activeTx,
      transactionClient: {
        issue: { findFirst: vi.fn().mockResolvedValue(bucket()) },
      },
    }
    const result = await service.transitionForDelivery(
      'org_1',
      'iss_1',
      'started',
      deliveryTx as unknown as Parameters<
        typeof service.transitionForDelivery
      >[3]
    )
    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('todo')
    expect(activeTx.updateIssue).not.toHaveBeenCalled()
  })

  it('still lets an ordinary Issue take a Goal', async () => {
    workStructure.resolveGoalById.mockResolvedValue({
      id: 'ms_1',
      projectId: 'prj_1',
    })
    const result = await service.update('org_1', 'iss_1', { goalId: 'ms_1' })
    expect(result.error?.code).not.toBe('projects/invalid-request')
  })
})

describe('listDueSoon', () => {
  it('returns issues due inside the window', async () => {
    repository.listIssuesDueBetween.mockResolvedValue([
      {
        id: 'iss_1',
        tenantId: tenant.id,
        projectId: 'prj_1',
        status: 'todo',
        dueDate: 1500n,
      },
      {
        id: 'iss_2',
        tenantId: tenant.id,
        projectId: 'prj_1',
        status: 'todo',
        dueDate: null,
      },
    ])

    const result = await service.listDueSoon('org_1', 1000, 2000)

    expect(result.error).toBeNull()
    expect(repository.listIssuesDueBetween).toHaveBeenCalledWith(
      tenant.id,
      1000n,
      2000n
    )
    expect(result.data).toEqual([
      { id: 'iss_1', projectId: 'prj_1', status: 'todo', dueDate: 1500 },
      { id: 'iss_2', projectId: 'prj_1', status: 'todo', dueDate: null },
    ])
  })

  it('fails when the tenant is unknown', async () => {
    tenants.resolveTenant.mockResolvedValue(null)

    const result = await service.listDueSoon('org_1', 1000, 2000)

    expect(result.error?.code).toBe('projects/tenant-not-found')
  })
})

describe('transitionForDelivery', () => {
  beforeEach(() => {
    workStructure.listWorkflowStates.mockReset()
  })

  it('leaves an already canceled Issue unchanged when transitioning to completed', async () => {
    workStructure.listWorkflowStates.mockResolvedValue({
      data: [
        {
          id: 'wfs_done',
          key: 'done',
          category: 'completed',
          position: 1,
          archivedAt: null,
        },
        {
          id: 'wfs_can',
          key: 'canceled',
          category: 'canceled',
          position: 2,
          archivedAt: null,
        },
      ],
      error: null,
    })
    const canceledIssue = issueRow({
      status: 'canceled',
      workflowStateId: 'wfs_can',
    })
    const deliveryTx = {
      ...activeTx,
      transactionClient: {
        issue: { findFirst: vi.fn().mockResolvedValue(canceledIssue) },
        projectDevelopmentPolicy: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      },
    }

    const result = await service.transitionForDelivery(
      'org_1',
      'iss_1',
      'completed',
      deliveryTx as unknown as Parameters<
        typeof service.transitionForDelivery
      >[3]
    )

    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('canceled')
    expect(activeTx.updateIssue).not.toHaveBeenCalled()
  })

  it('uses the team completed workflow state when the Issue belongs to a team with one', async () => {
    const teamIssue = issueRow({
      teamId: 'team_1',
      status: 'in-progress',
      workflowStateId: 'wfs_team_ip',
    })
    workStructure.listWorkflowStates.mockImplementation(
      async (_orgId: string, teamId?: string) => ({
        data:
          teamId === 'team_1'
            ? [
                {
                  id: 'wfs_team_ip',
                  key: 'in-progress',
                  category: 'started',
                  position: 1,
                  archivedAt: null,
                },
                {
                  id: 'wfs_team_shipped',
                  key: 'shipped',
                  category: 'completed',
                  position: 2,
                  archivedAt: null,
                },
              ]
            : [
                {
                  id: 'wfs_org_done',
                  key: 'done',
                  category: 'completed',
                  position: 1,
                  archivedAt: null,
                },
              ],
        error: null,
      })
    )
    workStructure.resolveWorkflowStateByKey.mockImplementation(
      async (_tenantId: string, key: string, teamId?: string | null) => {
        if (teamId === 'team_1' && key === 'shipped') {
          return {
            id: 'wfs_team_shipped',
            key: 'shipped',
            category: 'completed',
          }
        }
        if (teamId === 'team_1' && key === 'in-progress') {
          return {
            id: 'wfs_team_ip',
            key: 'in-progress',
            category: 'started',
          }
        }
        return null
      }
    )
    const deliveryTx = {
      ...activeTx,
      retrieveIssueForUpdate: vi.fn().mockResolvedValue(teamIssue),
      transactionClient: {
        issue: { findFirst: vi.fn().mockResolvedValue(teamIssue) },
        projectDevelopmentPolicy: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      },
    }

    const result = await service.transitionForDelivery(
      'org_1',
      'iss_1',
      'completed',
      deliveryTx as unknown as Parameters<
        typeof service.transitionForDelivery
      >[3]
    )

    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('shipped')
    expect(workStructure.listWorkflowStates).toHaveBeenCalledTimes(1)
    expect(workStructure.listWorkflowStates).toHaveBeenCalledWith(
      'org_1',
      'team_1'
    )
    expect(activeTx.updateIssue).toHaveBeenCalledWith(
      'iss_1',
      expect.objectContaining({
        status: 'shipped',
        workflowStateId: 'wfs_team_shipped',
      })
    )
  })

  it('falls back to organization workflow states when the team has no non-archived state of that category', async () => {
    const teamIssue = issueRow({
      teamId: 'team_1',
      status: 'in-progress',
      workflowStateId: 'wfs_team_ip',
    })
    workStructure.listWorkflowStates.mockImplementation(
      async (_orgId: string, teamId?: string) => ({
        data:
          teamId === 'team_1'
            ? [
                {
                  id: 'wfs_team_ip',
                  key: 'in-progress',
                  category: 'started',
                  position: 1,
                  archivedAt: null,
                },
                {
                  id: 'wfs_team_done_archived',
                  key: 'team-done',
                  category: 'completed',
                  position: 2,
                  archivedAt: 1700000000,
                },
              ]
            : [
                {
                  id: 'wfs_org_done',
                  key: 'done',
                  category: 'completed',
                  position: 1,
                  archivedAt: null,
                },
              ],
        error: null,
      })
    )
    workStructure.resolveWorkflowStateByKey.mockImplementation(
      async (_tenantId: string, key: string, teamId?: string | null) => {
        if (teamId === 'team_1' && key === 'in-progress') {
          return {
            id: 'wfs_team_ip',
            key: 'in-progress',
            category: 'started',
          }
        }
        if (!teamId && key === 'done') {
          return {
            id: 'wfs_org_done',
            key: 'done',
            category: 'completed',
          }
        }
        return null
      }
    )
    const deliveryTx = {
      ...activeTx,
      retrieveIssueForUpdate: vi.fn().mockResolvedValue(teamIssue),
      transactionClient: {
        issue: { findFirst: vi.fn().mockResolvedValue(teamIssue) },
        projectDevelopmentPolicy: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      },
    }

    const result = await service.transitionForDelivery(
      'org_1',
      'iss_1',
      'completed',
      deliveryTx as unknown as Parameters<
        typeof service.transitionForDelivery
      >[3]
    )

    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('done')
    expect(workStructure.listWorkflowStates).toHaveBeenNthCalledWith(
      1,
      'org_1',
      'team_1'
    )
    expect(workStructure.listWorkflowStates).toHaveBeenNthCalledWith(2, 'org_1')
    expect(activeTx.updateIssue).toHaveBeenCalledWith(
      'iss_1',
      expect.objectContaining({
        status: 'done',
        workflowStateId: 'wfs_org_done',
      })
    )
  })

  it('uses organization workflow states when the Issue has no team', async () => {
    const orgIssue = issueRow({
      teamId: null,
      status: 'in-progress',
      workflowStateId: 'wfs_org_ip',
    })
    workStructure.listWorkflowStates.mockResolvedValue({
      data: [
        {
          id: 'wfs_org_ip',
          key: 'in-progress',
          category: 'started',
          position: 1,
          archivedAt: null,
        },
        {
          id: 'wfs_org_done',
          key: 'done',
          category: 'completed',
          position: 2,
          archivedAt: null,
        },
      ],
      error: null,
    })
    workStructure.resolveWorkflowStateByKey.mockImplementation(
      async (_tenantId: string, key: string) => ({
        id: key === 'done' ? 'wfs_org_done' : `wfs_${key}`,
        key,
        category: key === 'done' ? 'completed' : 'started',
      })
    )
    const deliveryTx = {
      ...activeTx,
      retrieveIssueForUpdate: vi.fn().mockResolvedValue(orgIssue),
      transactionClient: {
        issue: { findFirst: vi.fn().mockResolvedValue(orgIssue) },
        projectDevelopmentPolicy: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      },
    }

    const result = await service.transitionForDelivery(
      'org_1',
      'iss_1',
      'completed',
      deliveryTx as unknown as Parameters<
        typeof service.transitionForDelivery
      >[3]
    )

    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('done')
    expect(workStructure.listWorkflowStates).toHaveBeenCalledTimes(1)
    expect(workStructure.listWorkflowStates).toHaveBeenCalledWith('org_1')
    expect(activeTx.updateIssue).toHaveBeenCalledWith(
      'iss_1',
      expect.objectContaining({
        status: 'done',
        workflowStateId: 'wfs_org_done',
      })
    )
  })
})

describe('advanceForDelivery', () => {
  const actor = { type: 'agent' as const, id: 'exe_1' }
  const states = [
    {
      id: 'wfs_todo',
      key: 'todo',
      category: 'unstarted',
      position: 1,
      archivedAt: null,
    },
    {
      id: 'wfs_in-progress',
      key: 'in-progress',
      category: 'started',
      position: 2,
      archivedAt: null,
    },
    {
      id: 'wfs_in-review',
      key: 'in-review',
      category: 'started',
      position: 3,
      archivedAt: null,
    },
    {
      id: 'wfs_done',
      key: 'done',
      category: 'completed',
      position: 4,
      archivedAt: null,
    },
    {
      id: 'wfs_canceled',
      key: 'canceled',
      category: 'canceled',
      position: 5,
      archivedAt: null,
    },
  ]

  async function advance(
    status: string,
    target: 'in-progress' | 'in-review' | 'done'
  ) {
    workStructure.listWorkflowStates.mockReset()
    workStructure.listWorkflowStates.mockResolvedValue({
      data: states,
      error: null,
    })
    const row = issueRow({ status, workflowStateId: `wfs_${status}` })
    repository.retrieve.mockResolvedValue(row)
    const tx = {
      ...activeTx,
      retrieveIssueForUpdate: vi.fn().mockResolvedValue(row),
      transactionClient: {
        issue: { findFirst: vi.fn().mockResolvedValue(row) },
        projectDevelopmentPolicy: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      },
    }
    const result = await service.advanceForDelivery(
      'org_1',
      'iss_1',
      target,
      tx as unknown as Parameters<typeof service.advanceForDelivery>[3],
      actor
    )
    return result
  }

  it('moves To do to In progress when work starts', async () => {
    const result = await advance('todo', 'in-progress')
    expect(result).toMatchObject({ moved: true, from: 'todo' })
    expect(activeTx.updateIssue).toHaveBeenCalledWith(
      'iss_1',
      expect.objectContaining({ status: 'in-progress' })
    )
  })

  it('moves In progress to In review and records the actor', async () => {
    const result = await advance('in-progress', 'in-review')
    expect(result).toMatchObject({ moved: true, from: 'in-progress' })
    expect(activeTx.updateIssue).toHaveBeenCalledWith(
      'iss_1',
      expect.objectContaining({ status: 'in-review' })
    )
    expect(activeTx.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({ actorType: 'agent', actorId: 'exe_1' })
    )
  })

  it('moves In review to Done when the PR merges', async () => {
    const result = await advance('in-review', 'done')
    expect(result).toMatchObject({ moved: true, from: 'in-review' })
    expect(activeTx.updateIssue).toHaveBeenCalledWith(
      'iss_1',
      expect.objectContaining({ status: 'done' })
    )
  })

  it.each([
    ['in-progress', 'in-progress'],
    ['in-review', 'in-progress'],
    ['in-review', 'in-review'],
    ['done', 'in-progress'],
    ['done', 'in-review'],
    ['done', 'done'],
  ] as const)(
    'never moves %s backwards or sideways to %s',
    async (status, target) => {
      const result = await advance(status, target)
      expect(result).toEqual({ moved: false, reason: 'not-forward' })
      expect(activeTx.updateIssue).not.toHaveBeenCalled()
    }
  )

  it.each(['in-progress', 'in-review', 'done'] as const)(
    'never touches a canceled Issue (%s)',
    async (target) => {
      const result = await advance('canceled', target)
      expect(result).toEqual({ moved: false, reason: 'not-forward' })
      expect(activeTx.updateIssue).not.toHaveBeenCalled()
    }
  )
})

describe('moveForClaim', () => {
  const actor = { type: 'agent' as const, id: 'exe_1' }
  const unstarted = {
    id: 'wfs_todo',
    key: 'todo',
    category: 'unstarted',
    position: 1,
    archivedAt: null,
  }
  const started = {
    id: 'wfs_in-progress',
    key: 'in-progress',
    category: 'started',
    position: 2,
    archivedAt: null,
  }

  function claimTx(options: { hasStarted: boolean; taken?: string[] }) {
    const row = issueRow()
    const create = vi.fn().mockResolvedValue({})
    const tx = {
      ...activeTx,
      retrieveIssueForUpdate: vi.fn().mockResolvedValue(row),
      transactionClient: {
        issue: {
          findFirst: vi.fn().mockResolvedValue({
            tenantId: tenant.id,
            status: 'todo',
            workflowStateId: 'wfs_todo',
            teamId: null,
          }),
        },
        workflowState: {
          findFirst: vi
            .fn()
            .mockResolvedValueOnce(options.hasStarted ? { id: 'x' } : null)
            .mockResolvedValue({ position: 1 }),
          findMany: vi
            .fn()
            .mockResolvedValue((options.taken ?? []).map((key) => ({ key }))),
          create,
        },
        projectDevelopmentPolicy: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      },
    }
    repository.retrieve.mockResolvedValue(row)
    workStructure.listWorkflowStates.mockReset()
    workStructure.listWorkflowStates.mockResolvedValue({
      data: [unstarted, started],
      error: null,
    })
    return { tx, create }
  }

  it('creates an In progress started state when the workflow has none, then moves the Issue and records where it was', async () => {
    const { tx, create } = claimTx({ hasStarted: false })
    const move = await service.moveForClaim(
      'org_1',
      'iss_1',
      tx as unknown as Parameters<typeof service.moveForClaim>[2],
      actor
    )
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        key: 'in-progress',
        name: 'In progress',
        category: 'started',
      }),
    })
    expect(move).toMatchObject({
      moved: true,
      previousStatus: 'todo',
      previousStateId: 'wfs_todo',
      startedStatus: 'in-progress',
    })
  })

  it('creates nothing when the workflow already has a started state', async () => {
    const { tx, create } = claimTx({ hasStarted: true })
    const move = await service.moveForClaim(
      'org_1',
      'iss_1',
      tx as unknown as Parameters<typeof service.moveForClaim>[2],
      actor
    )
    expect(create).not.toHaveBeenCalled()
    expect(move.moved).toBe(true)
  })
})
