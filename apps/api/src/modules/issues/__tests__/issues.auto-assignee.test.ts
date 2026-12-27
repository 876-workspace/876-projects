import type { Request, Response } from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSION_KEY } from '../../../http/person-attestation.js'
import {
  AUTO_ASSIGN_AGENT_WORK_SETTING_KEY,
  resolveAutomaticAssignee,
} from '../issues.auto-assignee.js'

const {
  tenants,
  projects,
  labels,
  layouts,
  workflows,
  automation,
  collaboration,
  workStructure,
  repository,
  issueLinks,
  txMock,
} = vi.hoisted(() => {
  const tx = {
    transactionClient: {
      issue: { findFirst: vi.fn() },
      execution: { findFirst: vi.fn() },
      workflowState: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
      },
      projectDevelopmentPolicy: { findFirst: vi.fn() },
      issueClaim: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      $executeRaw: vi.fn(),
      $executeRawUnsafe: vi.fn(),
    },
    retrieveIssueForUpdate: vi.fn(),
    allocateWorkspaceIssueNumber: vi.fn(),
    allocateIssueNumber: vi.fn(),
    createIssue: vi.fn(),
    createEvent: vi.fn(),
    setLabels: vi.fn(),
    updateIssue: vi.fn(),
    recordIdentifierAlias: vi.fn(),
    syncProjectIssueNumber: vi.fn(),
    teamIsActiveOnProject: vi.fn(),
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
    collaboration: {
      ensureFollows: vi.fn(),
      ensureFollowsForTenant: vi.fn(),
      notifyMentionedUsers: vi.fn(),
      mentionedUserIds: vi.fn(() => []),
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
      findExecutionRunContext: vi.fn(),
      isAutoAssignAgentWorkEnabled: vi.fn(),
      readDependencyOrderChecks: vi.fn(async () => null),
    },
    issueLinks: { summarizeLinks: vi.fn() },
    txMock: tx,
  }
})

vi.mock('../../tenants/index.js', () => tenants)
vi.mock('../../projects/index.js', () => projects)
vi.mock('../../labels/index.js', () => labels)
vi.mock('../../layouts/index.js', () => layouts)
vi.mock('../../workflows/index.js', () => workflows)
vi.mock('../../automation/index.js', () => automation)
vi.mock('../../collaboration/index.js', () => collaboration)
vi.mock('../../work-structure/index.js', () => workStructure)
vi.mock('../issues.repository.js', () => repository)
vi.mock('../issue-links.service.js', () => issueLinks)
vi.mock('../../../platform/workspace-membership.js', () => ({
  isWorkspaceMember: vi.fn(async () => true),
}))
vi.mock('../../delivery/delivery.status-cascade.js', () => ({
  cascadeGoalStatusSafely: vi.fn(async () => undefined),
}))
vi.mock('../issue-team-authorization.js', () => ({
  canBulkEditIssue: vi.fn(async () => true),
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: vi.fn(async () => []),
}))
vi.mock('../../delivery/delivery.repository.js', () => ({
  findExecutionRunCreator: vi.fn(async () => null),
}))
vi.mock('../../agent-sessions/agent-session.activity.js', () => ({
  agentSessionActivity: vi.fn((_req, _res, next) => next()),
}))
vi.mock('../../module-state/index.js', () => ({
  effectiveModules: vi.fn(async () => ({ data: [], error: null })),
}))
vi.mock('../../../http/internal-auth.js', () => ({
  requireInternalKey: vi.fn((_req, _res, next) => next()),
  requireOperatorReadOrInternal: vi.fn((_req, _res, next) => next()),
}))
vi.mock('../../../http/module-access.js', () => ({
  requireModules: vi.fn(
    () => (_req: unknown, _res: unknown, next: () => void) => next()
  ),
}))

const service = await import('../issues.service.js')
const { mutationContext } = await import('../issues.controller.js')

const tenant = {
  id: 'prjten_1',
  organizationId: 'org_1',
  triageProjectId: 'prj_1',
}

const STATES = {
  backlog: {
    id: 'wfs_backlog',
    key: 'backlog',
    category: 'backlog',
    position: 0,
    archivedAt: null,
  },
  todo: {
    id: 'wfs_todo',
    key: 'todo',
    category: 'unstarted',
    position: 1,
    archivedAt: null,
  },
  'in-progress': {
    id: 'wfs_in_progress',
    key: 'in-progress',
    category: 'started',
    position: 2,
    archivedAt: null,
  },
  'in-review': {
    id: 'wfs_in_review',
    key: 'in-review',
    category: 'started',
    position: 3,
    archivedAt: null,
  },
  done: {
    id: 'wfs_done',
    key: 'done',
    category: 'completed',
    position: 4,
    archivedAt: null,
  },
  canceled: {
    id: 'wfs_canceled',
    key: 'canceled',
    category: 'canceled',
    position: 5,
    archivedAt: null,
  },
} as const

type StateKey = keyof typeof STATES

function makeIssueRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'iss_1',
    tenantId: tenant.id,
    projectId: 'prj_1',
    teamId: null,
    number: 1,
    identifier: 'PROJ-1',
    title: 'Implement automatic assignee',
    summary: null,
    description: null,
    status: 'todo',
    workflowStateId: STATES.todo.id,
    typeKey: 'task',
    workItemTypeId: 'wit_1',
    workKind: null,
    goalId: null,
    taskListId: null,
    cycleId: null,
    releaseId: null,
    introducedInReleaseId: null,
    priority: 'none',
    assigneeUserId: null,
    creatorUserId: null,
    creatorActorId: null,
    parentIssueId: null,
    estimate: null,
    dueDate: null,
    plannedStartDate: null,
    plannedFinishDate: null,
    plannedDurationMinutes: null,
    position: 0,
    revision: 1,
    startedAt: null,
    completedAt: null,
    canceledAt: null,
    archivedAt: null,
    deletedAt: null,
    createdAt: 1000n,
    updatedAt: 1000n,
    clientVisible: false,
    project: { key: 'PROJ' },
    labels: [],
    ...overrides,
  }
}

let currentRow = makeIssueRow()

beforeEach(() => {
  vi.resetAllMocks()
  currentRow = makeIssueRow()
  tenants.resolveTenant.mockResolvedValue(tenant)
  layouts.enforceLayoutRules.mockResolvedValue({ data: null, error: null })
  workflows.checkTransition.mockResolvedValue({ data: null, error: null })
  workStructure.resolveWorkItemTypeByKey.mockResolvedValue({
    id: 'wit_1',
    key: 'task',
    hierarchyLevel: 1,
  })
  workStructure.resolveWorkflowStateByKey.mockImplementation(
    async (_tenantId: string, key: string) => STATES[key as StateKey] ?? null
  )
  workStructure.listWorkflowStates.mockResolvedValue({
    data: Object.values(STATES),
    error: null,
  })
  workStructure.listCustomFieldValuesForTenant.mockResolvedValue([])
  workStructure.getIssueStructure.mockResolvedValue({})
  issueLinks.summarizeLinks.mockResolvedValue(new Map())
  repository.getBatchEnrichment.mockResolvedValue(new Map())
  repository.retrieve.mockImplementation(async () => currentRow)
  repository.retrieveByIdentifier.mockImplementation(async () => currentRow)
  repository.findExecutionRunContext.mockResolvedValue(null)
  repository.isAutoAssignAgentWorkEnabled.mockResolvedValue(true)
  txMock.retrieveIssueForUpdate.mockImplementation(async () => currentRow)
  txMock.updateIssue.mockImplementation(
    async (_id: string, params: Record<string, unknown>) => {
      currentRow = {
        ...currentRow,
        ...params,
        revision: (currentRow.revision as number) + 1,
      }
      return currentRow
    }
  )
  txMock.createEvent.mockResolvedValue({})
  repository.transaction.mockImplementation(
    async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)
  )
  txMock.transactionClient.projectDevelopmentPolicy.findFirst.mockResolvedValue(
    null
  )
  txMock.transactionClient.workflowState.findFirst.mockResolvedValue({
    id: STATES['in-progress'].id,
  })
  txMock.transactionClient.execution.findFirst.mockResolvedValue(null)
  txMock.transactionClient.issueClaim.findFirst.mockResolvedValue(null)
  txMock.transactionClient.issueClaim.findMany.mockResolvedValue([])
  txMock.transactionClient.issueClaim.count.mockResolvedValue(0)
  txMock.transactionClient.issueClaim.create.mockResolvedValue({
    id: 'issueClaim_test_1',
  })
  txMock.transactionClient.issueClaim.update.mockResolvedValue({})
  txMock.transactionClient.issueClaim.updateMany.mockResolvedValue({ count: 0 })
  txMock.transactionClient.$executeRaw.mockResolvedValue(1)
  txMock.transactionClient.$executeRawUnsafe.mockResolvedValue(0)
})

describe('automatic assignee behaviour table (D01, D02)', () => {
  it('row 1: agent or API with Run creator moving To do -> In progress assigns Run creator with one event and returns assignee', async () => {
    repository.findExecutionRunContext.mockResolvedValue({
      runId: 'imprun_1',
      createdByUserId: 'usr_run_creator',
    })

    const result = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress' },
      {
        actor: { type: 'agent', id: 'agex_worker_1' },
        createSource: 'mcp',
        sessionId: 'agex_worker_1',
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.assigneeUserId).toBe('usr_run_creator')
    expect(txMock.updateIssue).toHaveBeenCalledTimes(1)
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      'iss_1',
      expect.objectContaining({
        status: 'in-progress',
        assigneeUserId: 'usr_run_creator',
      })
    )
    const assignedEvents = txMock.createEvent.mock.calls
      .map((call) => call[0])
      .filter((event) => event.type === 'assigned')
    expect(assignedEvents).toHaveLength(1)
    expect(assignedEvents[0]).toMatchObject({
      type: 'assigned',
      fromValue: null,
      toValue: 'usr_run_creator',
      metadata: {
        automatic: true,
        reason: 'status-started',
        sessionId: 'agex_worker_1',
        runId: 'imprun_1',
      },
    })
  })

  it('row 2: personal token with no Run moving To do -> In progress assigns token owner', async () => {
    const result = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress' },
      {
        createSource: 'api',
        tokenOwnerUserId: 'usr_token_owner',
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.assigneeUserId).toBe('usr_token_owner')
    const assignedEvents = txMock.createEvent.mock.calls
      .map((call) => call[0])
      .filter((event) => event.type === 'assigned')
    expect(assignedEvents).toHaveLength(1)
    expect(assignedEvents[0]).toMatchObject({
      type: 'assigned',
      fromValue: null,
      toValue: 'usr_token_owner',
      metadata: {
        automatic: true,
        reason: 'status-started',
      },
    })
  })

  it('row 3: service token with no Run leaves Issue unchanged', async () => {
    const result = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress' },
      {
        createSource: 'api',
        tokenOwnerUserId: null,
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.assigneeUserId).toBeNull()
    expect(
      txMock.createEvent.mock.calls.filter(
        (call) => call[0].type === 'assigned'
      )
    ).toHaveLength(0)
  })

  it('row 4: explicit assigneeUserId: null keeps Issue unassigned even for an agent with Run creator', async () => {
    repository.findExecutionRunContext.mockResolvedValue({
      runId: 'imprun_1',
      createdByUserId: 'usr_run_creator',
    })

    const result = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress', assigneeUserId: null },
      {
        actor: { type: 'agent', id: 'agex_worker_1' },
        createSource: 'mcp',
        sessionId: 'agex_worker_1',
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.assigneeUserId).toBeNull()
    expect(
      txMock.createEvent.mock.calls.filter(
        (call) => call[0].type === 'assigned'
      )
    ).toHaveLength(0)
  })

  it('row 5: existing assignee is never overridden', async () => {
    currentRow = makeIssueRow({ assigneeUserId: 'usr_existing' })
    repository.findExecutionRunContext.mockResolvedValue({
      runId: 'imprun_1',
      createdByUserId: 'usr_run_creator',
    })

    const result = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress' },
      {
        actor: { type: 'agent', id: 'agex_worker_1' },
        createSource: 'mcp',
        sessionId: 'agex_worker_1',
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.assigneeUserId).toBe('usr_existing')
    expect(
      txMock.createEvent.mock.calls.filter(
        (call) => call[0].type === 'assigned'
      )
    ).toHaveLength(0)
  })

  it('row 6: person in the web app moving status leaves Issue unchanged', async () => {
    const result = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress', actorUserId: 'usr_web_person' },
      {
        actor: { type: 'user', id: 'usr_web_person' },
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.assigneeUserId).toBeNull()
    expect(
      txMock.createEvent.mock.calls.filter(
        (call) => call[0].type === 'assigned'
      )
    ).toHaveLength(0)
  })

  it('row 7: agent moving In progress -> Done while still unassigned assigns Run creator', async () => {
    currentRow = makeIssueRow({
      status: 'in-progress',
      workflowStateId: STATES['in-progress'].id,
      assigneeUserId: null,
    })
    repository.findExecutionRunContext.mockResolvedValue({
      runId: 'imprun_2',
      createdByUserId: 'usr_run_creator',
    })

    const result = await service.update(
      'org_1',
      'iss_1',
      { status: 'done' },
      {
        actor: { type: 'agent', id: 'agex_worker_2' },
        createSource: 'mcp',
        sessionId: 'agex_worker_2',
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.assigneeUserId).toBe('usr_run_creator')
    const assignedEvents = txMock.createEvent.mock.calls
      .map((call) => call[0])
      .filter((event) => event.type === 'assigned')
    expect(assignedEvents).toHaveLength(1)
    expect(assignedEvents[0].metadata).toEqual({
      automatic: true,
      reason: 'status-done',
      sessionId: 'agex_worker_2',
      runId: 'imprun_2',
    })
  })

  it('also assigns on Backlog -> In progress and In progress -> In review when unassigned', async () => {
    currentRow = makeIssueRow({
      status: 'backlog',
      workflowStateId: STATES.backlog.id,
    })
    repository.findExecutionRunContext.mockResolvedValue({
      runId: 'imprun_b',
      createdByUserId: 'usr_owner',
    })

    const started = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress' },
      { actor: { type: 'agent', id: 'agex_1' }, createSource: 'mcp' }
    )
    expect(started.data?.assigneeUserId).toBe('usr_owner')

    vi.clearAllMocks()
    currentRow = makeIssueRow({
      status: 'in-progress',
      workflowStateId: STATES['in-progress'].id,
      assigneeUserId: null,
    })
    repository.findExecutionRunContext.mockResolvedValue({
      runId: 'imprun_r',
      createdByUserId: 'usr_reviewer',
    })
    repository.isAutoAssignAgentWorkEnabled.mockResolvedValue(true)

    const inReview = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-review' },
      { actor: { type: 'agent', id: 'agex_2' }, createSource: 'mcp' }
    )
    expect(inReview.data?.assigneeUserId).toBe('usr_reviewer')
    const assignedEvent = txMock.createEvent.mock.calls
      .map((call) => call[0])
      .find((event) => event.type === 'assigned')
    expect(assignedEvent?.metadata).toEqual({
      automatic: true,
      reason: 'status-review',
      sessionId: 'agex_2',
      runId: 'imprun_r',
    })
  })
})

describe('automatic assignee project setting, single event/notification, and multi-agent stickiness', () => {
  it('respects project setting autoAssignAgentWork when off', async () => {
    expect(AUTO_ASSIGN_AGENT_WORK_SETTING_KEY).toBe('autoAssignAgentWork')
    repository.findExecutionRunContext.mockResolvedValue({
      runId: 'imprun_1',
      createdByUserId: 'usr_run_creator',
    })
    repository.isAutoAssignAgentWorkEnabled.mockResolvedValue(false)

    const result = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress' },
      {
        actor: { type: 'agent', id: 'agex_worker_1' },
        createSource: 'mcp',
        sessionId: 'agex_worker_1',
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.assigneeUserId).toBeNull()
    expect(repository.isAutoAssignAgentWorkEnabled).toHaveBeenCalledWith(
      'org_1',
      'prj_1'
    )
    expect(
      txMock.createEvent.mock.calls.filter(
        (call) => call[0].type === 'assigned'
      )
    ).toHaveLength(0)
  })

  it('emits a single history event and a single notification/follow in the same transaction', async () => {
    repository.findExecutionRunContext.mockResolvedValue({
      runId: 'imprun_1',
      createdByUserId: 'usr_run_creator',
    })

    const result = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress' },
      {
        actor: { type: 'agent', id: 'agex_worker_1' },
        createSource: 'mcp',
        sessionId: 'agex_worker_1',
      }
    )

    expect(result.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledTimes(1)

    const assignedEvents = txMock.createEvent.mock.calls
      .map((call) => call[0])
      .filter((event) => event.type === 'assigned')
    expect(assignedEvents).toHaveLength(1)

    const updatedOutboxEvents = automation.appendOutboxEvent.mock.calls
      .map((call) => call[1])
      .filter((event) => event.type === 'work-item.updated')
    expect(updatedOutboxEvents).toHaveLength(1)
    expect(updatedOutboxEvents[0].payload.updatedFields).toContain(
      'assigneeUserId'
    )

    expect(collaboration.ensureFollows).toHaveBeenCalledTimes(1)
    expect(collaboration.ensureFollows).toHaveBeenCalledWith(
      txMock.transactionClient,
      tenant.id,
      [
        {
          subjectType: 'work-item',
          subjectId: 'iss_1',
          userId: 'usr_run_creator',
        },
      ]
    )
  })

  it('two agents on one Issue: the first assignment sticks and the second changes nothing', async () => {
    repository.findExecutionRunContext
      .mockResolvedValueOnce({
        runId: 'imprun_first',
        createdByUserId: 'usr_first_owner',
      })
      .mockResolvedValueOnce({
        runId: 'imprun_second',
        createdByUserId: 'usr_second_owner',
      })

    const first = await service.update(
      'org_1',
      'iss_1',
      { status: 'in-progress' },
      {
        actor: { type: 'agent', id: 'agex_first' },
        createSource: 'mcp',
        sessionId: 'agex_first',
      }
    )
    expect(first.error).toBeNull()
    expect(first.data?.assigneeUserId).toBe('usr_first_owner')

    const second = await service.update(
      'org_1',
      'iss_1',
      { status: 'done' },
      {
        actor: { type: 'agent', id: 'agex_second' },
        createSource: 'mcp',
        sessionId: 'agex_second',
      }
    )
    expect(second.error).toBeNull()
    expect(second.data?.assigneeUserId).toBe('usr_first_owner')

    const assignedEvents = txMock.createEvent.mock.calls
      .map((call) => call[0])
      .filter((event) => event.type === 'assigned')
    expect(assignedEvents).toHaveLength(1)
    expect(assignedEvents[0].toValue).toBe('usr_first_owner')
  })

  it('assigns on agent session start via moveForClaim in the same transaction', async () => {
    txMock.transactionClient.issue.findFirst.mockResolvedValue({
      id: 'iss_1',
      tenantId: tenant.id,
      projectId: 'prj_1',
      status: 'todo',
      workflowStateId: STATES.todo.id,
      teamId: null,
      creatorActorId: null,
      assigneeUserId: null,
      project: { key: 'PROJ' },
    })
    repository.findExecutionRunContext.mockResolvedValue({
      runId: 'imprun_session',
      createdByUserId: 'usr_session_owner',
    })

    const move = await service.moveForClaim(
      'org_1',
      'iss_1',
      txMock as unknown as Parameters<typeof service.moveForClaim>[2],
      { type: 'agent', id: 'agex_session_1' }
    )

    expect(move.moved).toBe(true)
    expect(currentRow.assigneeUserId).toBe('usr_session_owner')
    const assignedEvents = txMock.createEvent.mock.calls
      .map((call) => call[0])
      .filter((event) => event.type === 'assigned')
    expect(assignedEvents).toHaveLength(1)
    expect(assignedEvents[0].metadata).toEqual({
      automatic: true,
      reason: 'session-started',
      sessionId: 'agex_session_1',
      runId: 'imprun_session',
    })
  })

  it('assigns on agent session start via moveForClaim even when the Issue is already In progress', async () => {
    currentRow = makeIssueRow({
      status: 'in-progress',
      workflowStateId: STATES['in-progress'].id,
      assigneeUserId: null,
    })
    txMock.transactionClient.issue.findFirst.mockResolvedValue({
      id: 'iss_1',
      tenantId: tenant.id,
      projectId: 'prj_1',
      status: 'in-progress',
      workflowStateId: STATES['in-progress'].id,
      teamId: null,
      creatorActorId: null,
      assigneeUserId: null,
      project: { key: 'PROJ' },
    })
    repository.findExecutionRunContext.mockResolvedValue({
      runId: 'imprun_session_2',
      createdByUserId: 'usr_session_owner',
    })

    const move = await service.moveForClaim(
      'org_1',
      'iss_1',
      txMock as unknown as Parameters<typeof service.moveForClaim>[2],
      { type: 'agent', id: 'agex_session_2' }
    )

    expect(move.moved).toBe(false)
    expect(currentRow.assigneeUserId).toBe('usr_session_owner')
    const assignedEvents = txMock.createEvent.mock.calls
      .map((call) => call[0])
      .filter((event) => event.type === 'assigned')
    expect(assignedEvents).toHaveLength(1)
    expect(assignedEvents[0].metadata).toEqual({
      automatic: true,
      reason: 'session-started',
      sessionId: 'agex_session_2',
      runId: 'imprun_session_2',
    })
  })

  it('assigns an unassigned Issue on Run start through update() with one assignment event and the property and update outbox events', async () => {
    const result = await service.update(
      'org_1',
      'iss_1',
      {},
      {
        actor: { type: 'system' },
        createSource: 'api',
        autoAssign: {
          reason: 'run-started',
          runId: 'imprun_start',
          runCreatorUserId: 'usr_run_starter',
        },
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.assigneeUserId).toBe('usr_run_starter')
    expect(txMock.updateIssue).toHaveBeenCalledTimes(1)
    const assignedEvents = txMock.createEvent.mock.calls
      .map((call) => call[0])
      .filter((event) => event.type === 'assigned')
    expect(assignedEvents).toHaveLength(1)
    expect(assignedEvents[0].metadata).toEqual({
      automatic: true,
      reason: 'run-started',
      runId: 'imprun_start',
    })
    expect(automation.appendOutboxEvent).toHaveBeenCalledTimes(2)
    expect(automation.appendOutboxEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ type: 'work-item.property-changed' })
    )
    expect(automation.appendOutboxEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ type: 'work-item.updated' })
    )
  })

  it('Run start no-op leaves an already-assigned Issue untouched with zero events', async () => {
    currentRow = makeIssueRow({ assigneeUserId: 'usr_existing' })

    const result = await service.update(
      'org_1',
      'iss_1',
      {},
      {
        actor: { type: 'system' },
        createSource: 'api',
        autoAssign: {
          reason: 'run-started',
          runId: 'imprun_1',
          runCreatorUserId: 'usr_other',
        },
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.assigneeUserId).toBe('usr_existing')
    expect(txMock.updateIssue).not.toHaveBeenCalled()
    expect(txMock.createEvent).not.toHaveBeenCalled()
    expect(automation.appendOutboxEvent).not.toHaveBeenCalled()
  })
})

describe('resolveAutomaticAssignee precedence and mutationContext extraction', () => {
  it('prefers Run creator over token owner, and never assigns synthetic or agent identities', async () => {
    const resolved = await resolveAutomaticAssignee({
      existing: { assigneeUserId: null, projectId: 'prj_1' },
      body: { status: 'in-progress' },
      context: {
        organizationId: 'org_1',
        actor: { type: 'agent', id: 'agex_1' },
        createSource: 'mcp',
        sessionId: 'agex_1',
        tokenOwnerUserId: 'usr_token_owner',
      },
      status: {
        changed: true,
        fromCategory: 'unstarted',
        toKey: 'in-progress',
        toCategory: 'started',
      },
      resolvers: {
        findExecutionRun: async () => ({
          runId: 'imprun_1',
          createdByUserId: 'usr_run_creator',
        }),
        isProjectSettingEnabled: async () => true,
      },
    })
    expect(resolved).toBe('usr_run_creator')

    const synthetic = await resolveAutomaticAssignee({
      existing: { assigneeUserId: null, projectId: 'prj_1' },
      body: { status: 'in-progress' },
      context: {
        organizationId: 'org_1',
        createSource: 'api',
        tokenOwnerUserId: 'local-operator',
      },
      status: {
        changed: true,
        fromCategory: 'unstarted',
        toKey: 'in-progress',
        toCategory: 'started',
      },
      resolvers: {
        isProjectSettingEnabled: async () => true,
      },
    })
    expect(synthetic).toBeNull()
  })

  it('extracts caller signals cleanly in mutationContext for web, personal token, service token, and delegated worker', () => {
    const makeReq = (headers: Record<string, string | undefined>) =>
      ({
        params: { organizationId: 'org_1' },
        header: (name: string) => headers[name.toLowerCase()],
      }) as unknown as Request
    const makeRes = (locals: Record<string, unknown>) =>
      ({ locals }) as unknown as Response

    const webCtx = mutationContext(
      makeReq({}),
      makeRes({
        [SESSION_KEY]: {
          userId: 'usr_web',
          organizationId: 'org_1',
          permissions: [],
          modules: [],
        },
      })
    )
    expect(webCtx.actor).toEqual({ type: 'user', id: 'usr_web' })
    expect(webCtx.createSource).toBeUndefined()
    expect(webCtx.tokenOwnerUserId).toBeUndefined()

    const personalCtx = mutationContext(
      makeReq({}),
      makeRes({ projectsAuth: { userId: 'usr_personal', role: 'service' } })
    )
    expect(personalCtx.createSource).toBe('api')
    expect(personalCtx.tokenOwnerUserId).toBe('usr_personal')

    const serviceCtx = mutationContext(
      makeReq({}),
      makeRes({ projectsAuth: { userId: null, role: 'service' } })
    )
    expect(serviceCtx.createSource).toBe('api')
    expect(serviceCtx.tokenOwnerUserId).toBeNull()

    const delegatedCtx = mutationContext(
      makeReq({
        'x-issue-actor-type': 'agent',
        'x-issue-actor-id': 'agex_worker',
        'x-actor-user-id': 'usr_spoofed',
      }),
      makeRes({
        projectsAuth: { userId: null, role: 'worker' },
        projectsDelegation: {
          executionId: 'agex_worker',
          claims: { runId: 'imprun_delegated' },
        },
      })
    )
    expect(delegatedCtx.createSource).toBe('mcp')
    expect(delegatedCtx.sessionId).toBe('agex_worker')
    expect(delegatedCtx.runId).toBe('imprun_delegated')
    expect(delegatedCtx.tokenOwnerUserId).toBeNull()
  })
})
