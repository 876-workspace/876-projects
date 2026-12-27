import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const templatesRepo = vi.hoisted(() => ({
  retrieveIssueTemplate: vi.fn(),
  listTemplateVersions: vi.fn(),
}))
vi.mock('../../templates/templates.repository.js', () => templatesRepo)

const issueDrafts = vi.hoisted(() => ({
  findDraft: vi.fn(),
  consumeDraft: vi.fn(),
}))
vi.mock('../issue-drafts.repository.js', () => issueDrafts)

const {
  layoutsRepo,
  projectCustomFieldsRepo,
  tenantsRepo,
  projectsRepo,
  labelsRepo,
  commentsRepo,
  workStructureRepo,
  goalDetailsRepo,
  goalListRepo,
  taskListsRepo,
  cyclesRepo,
  releasesRepo,
  repository,
  issueLinksRepo,
  txMock,
  ganttRepo,
  baselinesRepo,
  automation,
  workflows,
  collaboration,
} = vi.hoisted(() => {
  const transactionClient = {
    transaction: 'projects-test-transaction',
    workflowState: { findFirst: vi.fn() },
    project: { findFirst: vi.fn() },
    execution: { findFirst: vi.fn() },
    issue: { findFirst: vi.fn() },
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
  }
  const tx = {
    transactionClient,
    allocateWorkspaceIssueNumber: vi.fn(),
    retrieveIssueForUpdate: vi.fn(),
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
    tenantsRepo: {
      retrieveByOrganization: vi.fn(),
    },
    projectsRepo: {
      retrieve: vi.fn(),
      retrieveByKey: vi.fn(),
    },
    labelsRepo: {
      list: vi.fn(),
      retrieve: vi.fn(),
      retrieveByName: vi.fn(),
      create: vi.fn(),
    },
    commentsRepo: {
      list: vi.fn(),
      count: vi.fn(),
      retrieve: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteIssueWithActivity: vi.fn(),
      softDelete: vi.fn(),
      hardDelete: vi.fn(),
    },
    workStructureRepo: {
      retrieveWorkflowState: vi.fn(),
      retrieveWorkflowStateByKey: vi.fn(),
      listWorkflowStates: vi.fn(),
      retrieveDefaultWorkflowState: vi.fn(),
      retrieveWorkItemType: vi.fn(),
      retrieveWorkItemTypeByKey: vi.fn(),
      retrieveDefaultWorkItemType: vi.fn(),
      listWorkItemTypes: vi.fn(),
      retrieveGoal: vi.fn(),
      lockLiveGoal: vi.fn(),
      listCustomFields: vi.fn(),
      listCustomFieldValues: vi.fn(),
      retrieveCustomField: vi.fn(),
      upsertCustomFieldValue: vi.fn(),
      clearCustomFieldValue: vi.fn(),
    },
    // Goal detail/list repositories connect to the DB
    // pool at module-eval time via `work-structure/index.js`. Mock them here
    // so importing `issues.service.js` does not require `PROJECTS_DATABASE_URL`.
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
      isTeamCycleEnabled: vi.fn().mockResolvedValue(false),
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
    releasesRepo: {
      retrieveReleaseById: vi.fn(),
    },
    repository: {
      getTriageSettings: vi.fn(async () => null),
      findTriageMember: vi.fn(),
      findTriageState: vi.fn(),
      list: vi.fn(),
      count: vi.fn(),
      retrieve: vi.fn(),
      retrieveByIdentifier: vi.fn(),
      getBranchFormat: vi.fn(async () => '{identifier}-{slug}'),
      retrieveByRef: vi.fn(),
      listEvents: vi.fn(),
      deleteIssueWithActivity: vi.fn(),
      softDelete: vi.fn(),
      hardDelete: vi.fn(),
      getBatchEnrichment: vi.fn(),
      listIssueOrderScope: vi.fn(),
      createIssueTransaction: vi.fn(() => tx),
      transaction: vi.fn(),
      readDependencyDateChecks: vi.fn(),
      readDependencyOrderChecks: vi.fn(),
      findExecutionRunContext: vi.fn(async () => null),
      isAutoAssignAgentWorkEnabled: vi.fn(async () => true),
    },
    issueLinksRepo: {
      listRelations: vi.fn(),
      findRelation: vi.fn(),
      findUnorderedRelation: vi.fn(),
      createRelation: vi.fn(),
      deleteRelation: vi.fn(),
      listPredecessorLinks: vi.fn(),
      listSuccessorLinks: vi.fn(),
      listSuccessorDependencies: vi.fn(),
      findDependency: vi.fn(),
      findDependencyBetween: vi.fn(),
      createDependency: vi.fn(),
      updateDependency: vi.fn(),
      deleteDependency: vi.fn(),
      listSuccessorIds: vi.fn(),
      listRelationsForIssues: vi.fn(),
      listDependenciesForIssues: vi.fn(),
      listIssueStatuses: vi.fn(),
    },
    automation: { appendOutboxEvent: vi.fn() },
    workflows: { checkTransition: vi.fn() },
    collaboration: {
      ensureFollows: vi.fn(),
      ensureFollowsForTenant: vi.fn(),
      notifyMentionedUsers: vi.fn(),
      mentionedUserIds: vi.fn(() => []),
    },
    txMock: tx,
    ganttRepo: {
      listGanttGoals: vi.fn(),
      listGanttTaskLists: vi.fn(),
      listGanttIssues: vi.fn(),
      listGanttDependencies: vi.fn(),
    },
    baselinesRepo: {
      listBaselines: vi.fn(),
      retrieveBaseline: vi.fn(),
      countBaselineItems: vi.fn(),
      countBaselineItemsMany: vi.fn(),
      listBaselineItems: vi.fn(),
      createBaseline: vi.fn(),
      createBaselineItems: vi.fn(),
      deleteBaseline: vi.fn(),
    },
  }
})

vi.mock('../../releases/release-intelligence.repository.js', () => ({
  listEntriesForIssues: async () => [],
}))
vi.mock('../../issue-claims/issue-claim.reads.js', () => ({
  liveClaimsForIssues: async () => new Map(),
}))
vi.mock('../../tenants/tenants.repository.js', () => tenantsRepo)
vi.mock('../../projects/projects.repository.js', () => projectsRepo)
vi.mock('../../labels/labels.repository.js', () => labelsRepo)
vi.mock('../../comments/comments.repository.js', () => commentsRepo)
vi.mock(
  '../../work-structure/work-structure.repository.js',
  () => workStructureRepo
)
vi.mock(
  '../../work-structure/goal-details.repository.js',
  () => goalDetailsRepo
)
const triageRepo = vi.hoisted(() => ({
  upsertEntry: vi.fn(async () => ({})),
  getTeamTriageConfig: vi.fn(async () => null),
}))
vi.mock('../../work-structure/team-triage.repository.js', () => triageRepo)
vi.mock('../../work-structure/goal-list.repository.js', () => goalListRepo)
vi.mock('../../work-structure/task-lists.repository.js', () => taskListsRepo)
vi.mock('../../work-structure/cycles.repository.js', () => cyclesRepo)
vi.mock('../../releases/releases.repository.js', () => releasesRepo)
vi.mock('../issues.repository.js', () => repository)
vi.mock('../issue-links.repository.js', () => issueLinksRepo)
vi.mock('../../automation/index.js', () => automation)
vi.mock('../../workflows/index.js', () => workflows)
vi.mock('../../collaboration/index.js', () => collaboration)

vi.mock('../../projects/gantt.repository.js', () => ganttRepo)
vi.mock('../../projects/baselines.repository.js', () => baselinesRepo)
vi.mock('../../layouts/layouts.repository.js', () => layoutsRepo)
vi.mock(
  '../../custom-fields/project-custom-fields.repository.js',
  () => projectCustomFieldsRepo
)
const service = await import('../issues.service.js')
const { createIssuesRouter } = await import('../issues.routes.js')
const { createIssueWithTemplate } = await import(
  '../../templates/issue-templates.controller.js'
)
const { errorHandler } = await import('../../../http/error-handler.js')

const tenant = {
  id: 'prjten_test_1',
  organizationId: 'org_test_1',
  triageProjectId: 'prj_triage_1',
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

const mockProjectRow = {
  id: 'prj_alpha_1',
  tenantId: tenant.id,
  name: 'Console Platform',
  key: 'CONSOLE',
  slug: 'console-platform',
  description: 'Main console UI project',
  leadUserId: 'usr_lead_1',
  status: 'planned',
  health: 'on-track',
  startDate: 1787767200n,
  targetDate: 1788767200n,
  nextIssueNumber: 1,
  customerId: null,
  defaultWorkItemTypeId: null,
  position: 0,
  archivedAt: null,
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

const mockTriageProject = {
  ...mockProjectRow,
  id: 'prj_triage_1',
  name: 'Triage',
  key: 'TRI',
  slug: 'triage',
  description: null,
  leadUserId: null,
  status: 'active',
  startDate: null,
  targetDate: null,
  nextIssueNumber: 5,
}

const mockIssueRow = {
  id: 'iss_test_1',
  tenantId: tenant.id,
  projectId: mockProjectRow.id,
  number: 1,
  identifier: 'CONSOLE-1',
  title: 'Test issue title',
  description: 'Test issue description',
  status: 'todo',
  workflowStateId: 'wfs_todo_1',
  typeKey: 'task',
  workItemTypeId: 'wit_task_1',
  goalId: null,
  taskListId: null,
  cycleId: null,
  priority: 'none',
  assigneeUserId: null,
  creatorUserId: 'usr_creator_1',
  parentIssueId: null,
  estimate: null,
  dueDate: null,
  position: 0,
  revision: 0,
  startedAt: null,
  completedAt: null,
  canceledAt: null,
  deletedAt: null,
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
  project: { key: 'CONSOLE' },
  labels: [],
}

const mockIssueEventRow = {
  id: 'isev_test_1',
  tenantId: tenant.id,
  issueId: mockIssueRow.id,
  actorUserId: 'usr_creator_1',
  type: 'created',
  fromValue: null,
  toValue: 'CONSOLE-1',
  createdAt: 1787767200n,
}

const taskType = {
  id: 'wit_task_1',
  tenantId: tenant.id,
  key: 'task',
  name: 'Task',
  iconKey: 'check-square',
  color: '#2563eb',
  hierarchyLevel: 1,
  description: null,
  isDefault: true,
  position: 0,
  archivedAt: null,
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

const subtaskType = {
  ...taskType,
  id: 'wit_subtask_1',
  key: 'subtask',
  name: 'Subtask',
  hierarchyLevel: 0,
  isDefault: false,
}

const epicType = {
  ...taskType,
  id: 'wit_epic_1',
  key: 'epic',
  name: 'Epic',
  hierarchyLevel: 2,
  isDefault: false,
}

const todoState = {
  id: 'wfs_todo_1',
  tenantId: tenant.id,
  key: 'todo',
  name: 'To do',
  category: 'unstarted',
  color: '#64748b',
  description: null,
  isDefault: true,
  position: 0,
  archivedAt: null,
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

function issuesApp() {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/issues',
    createIssuesRouter((_req, _res, next) => next())
  )
  app.use(errorHandler)
  return app
}

async function requestJson(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
) {
  const app = issuesApp()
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

    return {
      status: response.status,
      body: await response.json(),
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

beforeEach(() => {
  layoutsRepo.listLayouts.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFields.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValues.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValuesForProjects.mockResolvedValue(
    []
  )
  vi.clearAllMocks()
  repository.readDependencyDateChecks.mockResolvedValue(null)
  repository.readDependencyOrderChecks.mockResolvedValue(null)
  workflows.checkTransition.mockResolvedValue({ data: null, error: null })
  delete process.env.DELETION_MODE
  issueLinksRepo.listRelations.mockResolvedValue([])
  issueLinksRepo.findRelation.mockResolvedValue(null)
  issueLinksRepo.findUnorderedRelation.mockResolvedValue(null)
  issueLinksRepo.listPredecessorLinks.mockResolvedValue([])
  issueLinksRepo.listSuccessorLinks.mockResolvedValue([])
  issueLinksRepo.listSuccessorDependencies.mockResolvedValue([])
  issueLinksRepo.findDependency.mockResolvedValue(null)
  issueLinksRepo.findDependencyBetween.mockResolvedValue(null)
  issueLinksRepo.listSuccessorIds.mockResolvedValue([])
  issueLinksRepo.listRelationsForIssues.mockResolvedValue([])
  issueLinksRepo.listDependenciesForIssues.mockResolvedValue([])
  issueLinksRepo.listIssueStatuses.mockResolvedValue(new Map())
  tenantsRepo.retrieveByOrganization.mockResolvedValue(tenant)
  projectsRepo.retrieve.mockImplementation(
    async (_tenantId: string, id: string) => {
      if (id === mockProjectRow.id) return mockProjectRow
      if (id === mockTriageProject.id) return mockTriageProject
      return null
    }
  )
  projectsRepo.retrieveByKey.mockImplementation(
    async (_tenantId: string, key: string) => {
      if (key === 'CONSOLE') return mockProjectRow
      if (key === 'TRI') return mockTriageProject
      return null
    }
  )
  repository.getBatchEnrichment.mockImplementation(
    async (issueIds: string[]) => {
      const map = new Map()
      for (const id of issueIds)
        map.set(id, { labels: [], commentCount: 0, subIssueCount: 0 })
      return map
    }
  )
  workStructureRepo.retrieveWorkflowState.mockResolvedValue(todoState)
  workStructureRepo.retrieveWorkflowStateByKey.mockImplementation(
    async (_tenantId: string, key: string) =>
      key === 'todo'
        ? todoState
        : {
            ...todoState,
            key,
            category:
              key === 'done'
                ? 'completed'
                : key === 'canceled'
                  ? 'canceled'
                  : key === 'in-progress' || key === 'in-review'
                    ? 'started'
                    : 'unstarted',
          }
  )
  workStructureRepo.retrieveDefaultWorkflowState.mockResolvedValue(todoState)
  workStructureRepo.listWorkflowStates.mockResolvedValue([])
  workStructureRepo.retrieveWorkItemType.mockResolvedValue(taskType)
  workStructureRepo.retrieveWorkItemTypeByKey.mockImplementation(
    async (_tenantId: string, key: string) => ({ ...taskType, key })
  )
  workStructureRepo.retrieveDefaultWorkItemType.mockResolvedValue(taskType)
  workStructureRepo.listWorkItemTypes.mockResolvedValue([subtaskType, taskType])
  workStructureRepo.retrieveGoal.mockResolvedValue(null)
  workStructureRepo.lockLiveGoal.mockResolvedValue(null)
  workStructureRepo.listCustomFields.mockResolvedValue([])
  workStructureRepo.listCustomFieldValues.mockResolvedValue([])
  repository.deleteIssueWithActivity.mockResolvedValue(true)
  repository.listIssueOrderScope.mockResolvedValue([])
  repository.transaction.mockImplementation(
    async (callback: (tx: typeof txMock) => unknown) => callback(txMock)
  )
  txMock.retrieveIssueForUpdate.mockImplementation(
    (tenantId: string, ref: string) =>
      ref.startsWith('iss_')
        ? repository.retrieve(tenantId, ref)
        : repository.retrieveByIdentifier(tenantId, ref.toUpperCase())
  )
  txMock.allocateWorkspaceIssueNumber.mockResolvedValue({
    projectId: null,
    key: 'ISS',
    number: 1,
  })
  txMock.allocateIssueNumber.mockResolvedValue({
    projectId: mockProjectRow.id,
    key: mockProjectRow.key,
    number: 1,
  })
  txMock.createIssue.mockImplementation(
    async (params: typeof mockIssueRow) => ({ ...mockIssueRow, ...params })
  )
  txMock.createEvent.mockResolvedValue(mockIssueEventRow)
  txMock.setLabels.mockResolvedValue(undefined)
  txMock.updateIssue.mockImplementation(
    async (_id: string, params: Partial<typeof mockIssueRow>) => ({
      ...mockIssueRow,
      ...params,
    })
  )
  txMock.teamIsActiveOnProject.mockResolvedValue(true)
  txMock.recordIdentifierAlias.mockResolvedValue(undefined)
  txMock.syncProjectIssueNumber.mockResolvedValue(undefined)
  txMock.transactionClient.workflowState.findFirst.mockResolvedValue(todoState)
  txMock.transactionClient.project.findFirst.mockResolvedValue(mockProjectRow)
  txMock.transactionClient.execution.findFirst.mockResolvedValue(null)
  txMock.transactionClient.issue.findFirst.mockResolvedValue(null)
  txMock.transactionClient.projectDevelopmentPolicy.findFirst.mockResolvedValue(
    null
  )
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

describe('POST /issues/check', () => {
  // The create handler production mounts, templates included.
  async function post(path: '' | '/check', body: Record<string, unknown>) {
    const app = express()
    app.use(express.json())
    app.use(
      '/v1/organizations/:organizationId/issues',
      createIssuesRouter(undefined, createIssueWithTemplate)
    )
    app.use(errorHandler)
    return request(app)
      .post(`/v1/organizations/org_test_1/issues${path}`)
      .set('x-876-service-token', 'scoped-test-token')
      .send({ projectId: mockProjectRow.id, title: 'Keep filters', ...body })
  }

  it.each([
    {
      name: 'an unknown type',
      body: { typeKey: 'enhancement' },
      code: 'projects/work-item-type-not-found',
    },
    {
      name: 'a Goal of another project',
      body: { goalId: 'ms_other' },
      code: 'projects/goal-in-another-project',
    },
  ])('refuses $name as create does', async ({ body, code }) => {
    workStructureRepo.retrieveWorkItemTypeByKey.mockResolvedValue(null)
    workStructureRepo.retrieveGoal.mockResolvedValue({
      id: 'ms_other',
      projectId: 'prj_other',
    })

    const check = await post('/check', body)
    const create = await post('', body)

    expect(check.body.error.code).toBe(code)
    expect(check.body).toEqual(create.body)
    expect(check.status).toBe(create.status)
    expect(repository.transaction).not.toHaveBeenCalled()
  })

  it('applies the template that create would apply', async () => {
    templatesRepo.retrieveIssueTemplate.mockResolvedValue({
      id: 'tpl_1',
      teamId: null,
      currentVersion: 1,
    })
    templatesRepo.listTemplateVersions.mockResolvedValue([
      {
        version: 1,
        definition: {
          schemaVersion: 1,
          defaults: { typeKey: 'enhancement' },
        },
      },
    ])
    workStructureRepo.retrieveWorkItemTypeByKey.mockResolvedValue(null)

    const response = await post('/check', { templateId: 'tpl_1' })

    expect(response.body.error.code).toBe('projects/work-item-type-not-found')
    expect(repository.transaction).not.toHaveBeenCalled()
  })

  it('accepts a valid body and writes nothing, not even a new label', async () => {
    labelsRepo.list.mockResolvedValue([])

    const response = await post('/check', { labelIds: ['brand-new'] })

    expect(response.status).toBe(200)
    expect(response.body.data).toEqual({ object: 'issue.check', valid: true })
    expect(labelsRepo.create).not.toHaveBeenCalled()
    expect(repository.transaction).not.toHaveBeenCalled()
    expect(txMock.createIssue).not.toHaveBeenCalled()
  })
})

describe('issues module', () => {
  it('rejects Issue labels and run details on create and update', async () => {
    const url = '/v1/organizations/org_test_1/issues'
    const create = await request(issuesApp())
      .post(url)
      .set('x-876-service-token', 'scoped-test-token')
      .send({ title: 'P10: Apply storage migrations' })
    expect(create.status).toBe(400)
    expect(create.body.error.message).toBe(
      'TITLE_LABEL_CODE: remove "P10:" — see projects/titles'
    )
    expect(txMock.createIssue).not.toHaveBeenCalled()

    repository.retrieve.mockResolvedValue(mockIssueRow)
    const update = await request(issuesApp())
      .patch(`${url}/${mockIssueRow.id}`)
      .set('x-876-service-token', 'scoped-test-token')
      .send({ description: 'Run with Codex Sol high.' })
    expect(update.status).toBe(400)
    expect(update.body.error.message).toContain('RECORD_RUN_DETAIL')
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('names every writing problem of an Issue in one answer', async () => {
    const create = await request(issuesApp())
      .post('/v1/organizations/org_test_1/issues')
      .set('x-876-service-token', 'scoped-test-token')
      .send({
        title: 'P10: Apply storage migrations',
        description: 'Run with Codex Sol high.',
      })
    expect(create.status).toBe(400)
    expect(create.body.error.message).toContain('TITLE_LABEL_CODE')
    expect(create.body.error.message).toContain('; RECORD_RUN_DETAIL')
  })

  it('refuses an Issue without a description from an agent and lets a person save one', async () => {
    const url = '/v1/organizations/org_test_1/issues'
    const agent = await request(issuesApp())
      .post(url)
      .set('x-876-service-token', 'scoped-test-token')
      .set('x-issue-actor-type', 'agent')
      .set('x-issue-actor-id', 'agex_1')
      .send({ projectId: mockProjectRow.id, title: 'Customers keep list filters', typeKey: 'bug' })
    expect(agent.status).toBe(400)
    expect(agent.body.error).toMatchObject({
      param: 'description',
      message: expect.stringContaining(
        'description: an Issue needs a description. Headings for bug: Summary, Steps to reproduce'
      ),
    })
    expect(txMock.createIssue).not.toHaveBeenCalled()

    repository.retrieve.mockResolvedValue(mockIssueRow)
    const cleared = await request(issuesApp())
      .patch(`${url}/${mockIssueRow.id}`)
      .set('x-876-service-token', 'scoped-test-token')
      .set('x-issue-actor-type', 'agent')
      .set('x-issue-actor-id', 'agex_1')
      .send({ description: '  ' })
    expect(cleared.status).toBe(400)
    expect(txMock.updateIssue).not.toHaveBeenCalled()

    const person = await request(issuesApp())
      .post(url)
      .set('x-876-service-token', 'scoped-test-token')
      .send({ projectId: mockProjectRow.id, title: 'Customers keep list filters' })
    expect(person.status).not.toBe(400)
  })

  it('returns an advisory with a created Issue that claims an outcome', async () => {
    const response = await request(issuesApp())
      .post('/v1/organizations/org_test_1/issues')
      .set('x-876-service-token', 'scoped-test-token')
      .send({
        projectId: mockProjectRow.id,
        title: 'Storage enforcement works',
      })
    expect(response.status).toBe(201)
    expect(response.body.data.writingWarnings).toEqual([
      expect.stringContaining('TITLE_OUTCOME_CLAIM'),
    ])
  })

  it('rejects more than 250 bulk issue ids before opening a transaction', async () => {
    const result = await service.bulkUpdate(
      tenant.organizationId,
      {
        issueIds: Array.from({ length: 251 }, (_, i) => `iss_${i}`),
        operations: [{ type: 'archive' }],
      },
      { actor: { type: 'agent', id: 'agent_1' } }
    )
    expect(result.error?.code).toBe('projects/bulk-issue-update-invalid')
    expect(repository.transaction).not.toHaveBeenCalled()
  })

  it('rejects every selected issue when one revision is stale', async () => {
    txMock.retrieveIssueForUpdate.mockImplementation(
      async (_tenantId: string, id: string) => ({
        ...mockIssueRow,
        id,
        revision: id === 'iss_2' ? 3 : 2,
      })
    )
    const result = await service.bulkUpdate(
      tenant.organizationId,
      {
        issueIds: ['iss_2', 'iss_1'],
        operations: [{ type: 'set-priority', value: 'high' }],
        expectedRevisions: { iss_1: 2, iss_2: 2 },
      },
      { actor: { type: 'agent', id: 'agent_1' } }
    )
    expect(result.error).toMatchObject({
      code: 'projects/issue-revision-conflict',
      details: {
        conflicts: [
          { issueId: 'iss_2', expectedRevision: 2, currentRevision: 3 },
        ],
      },
    })
    expect(
      txMock.retrieveIssueForUpdate.mock.calls.map((call) => call[1])
    ).toEqual(['iss_1', 'iss_2'])
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('rejects all issues when Team policy denies one selected row', async () => {
    txMock.retrieveIssueForUpdate.mockImplementation(
      async (_tenantId: string, id: string) => ({
        ...mockIssueRow,
        id,
        teamId: id === 'iss_2' ? 'team_denied' : 'team_allowed',
      })
    )
    const result = await service.bulkUpdate(
      tenant.organizationId,
      {
        issueIds: ['iss_1', 'iss_2'],
        operations: [{ type: 'set-priority', value: 'high' }],
      },
      {
        actor: { type: 'agent', id: 'agent_1' },
        authorizeBulkIssue: async (issue) => issue.teamId !== 'team_denied',
      }
    )
    expect(result.error?.code).toBe('projects/issue-not-found')
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('refuses to bulk-link an Issue to a Goal in another Project', async () => {
    txMock.retrieveIssueForUpdate.mockResolvedValue({
      ...mockIssueRow,
      id: 'iss_1',
    })
    workStructureRepo.retrieveGoal.mockResolvedValue({
      id: 'goal_elsewhere',
      projectId: 'prj_elsewhere',
      deletedAt: null,
    })

    const result = await service.bulkUpdate(
      tenant.organizationId,
      {
        issueIds: ['iss_1'],
        operations: [{ type: 'set-goal', goalId: 'goal_elsewhere' }],
      },
      { actor: { type: 'agent', id: 'agent_1' } }
    )

    expect(result.error).toMatchObject({
      code: 'projects/bulk-issue-update-invalid',
      details: {
        failures: [
          {
            issueId: 'iss_1',
            code: 'projects/goal-in-another-project',
          },
        ],
      },
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('aborts the transaction when a later issue fails validation', async () => {
    txMock.retrieveIssueForUpdate.mockImplementation(
      async (_tenantId: string, id: string) => ({
        ...mockIssueRow,
        id,
        status: id === 'iss_2' ? 'backlog' : 'todo',
      })
    )
    workflows.checkTransition.mockImplementation(
      async (input: { fromStateKey: string }) =>
        input.fromStateKey === 'backlog'
          ? {
              data: null,
              error: {
                code: 'projects/transition-not-allowed',
                message: 'Transition not allowed.',
                httpStatus: 422,
              },
            }
          : { data: null, error: null }
    )
    const result = await service.bulkUpdate(
      tenant.organizationId,
      {
        issueIds: ['iss_1', 'iss_2'],
        operations: [{ type: 'set-status', value: 'done' }],
      },
      { actor: { type: 'agent', id: 'agent_1' } }
    )
    expect(txMock.updateIssue).toHaveBeenCalledTimes(1)
    expect(result.error).toMatchObject({
      code: 'projects/bulk-issue-update-invalid',
      details: {
        failures: [
          { issueId: 'iss_2', code: 'projects/transition-not-allowed' },
        ],
      },
    })
  })
  it('create allocates identifier as KEY-N from the prefix sequence', async () => {
    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'First issue identifier test',
    })

    expect(result.error).toBeNull()
    expect(result.data?.identifier).toBe('CONSOLE-1')
    expect(result.data?.number).toBe(1)
    expect(result.data?.projectKey).toBe('CONSOLE')
  })

  it('rejects a new outside date before allocating an Issue number when enforcing project dates', async () => {
    const project = {
      ...mockProjectRow,
      startDate: 86400n,
      startDatePrecision: 'day',
    }
    projectsRepo.retrieve.mockResolvedValue(project)
    const preferences = await import('../../preferences/preferences.service.js')
    const retrieve = vi.spyOn(preferences, 'retrieve').mockResolvedValueOnce({
      key: 'planning.enforceProjectDateBoundaries',
      value: true,
      source: 'project',
      enforced: true,
      sourceScopeId: project.id,
      revision: 1,
      lockedBy: null,
    })
    try {
      const result = await service.create('org_test_1', {
        projectId: project.id,
        title: 'Create before project start',
        dueDate: 0,
      })
      expect(result.error).toMatchObject({
        code: 'projects/invalid-request',
        param: 'dueDate',
      })
      expect(txMock.createIssue).not.toHaveBeenCalled()
    } finally {
      retrieve.mockRestore()
    }
  })

  it('create allocates a prefix sequence number and creates the issue inside one transaction', async () => {
    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Transaction callback test',
    })

    expect(result.error).toBeNull()
    expect(repository.transaction).toHaveBeenCalledWith(expect.any(Function))
    expect(repository.transaction).toHaveBeenCalledTimes(1)
    expect(txMock.allocateIssueNumber).toHaveBeenCalledWith(
      mockProjectRow.id,
      undefined
    )
    expect(txMock.allocateIssueNumber).toHaveBeenCalledTimes(1)
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: mockProjectRow.id,
        number: 1,
        identifier: 'CONSOLE-1',
      })
    )
  })

  it('uses the allocated lead Team workflow when no Team was specified', async () => {
    const state = { ...todoState, id: 'wfs_team', key: 'ready' }
    txMock.allocateIssueNumber.mockResolvedValueOnce({
      projectId: mockProjectRow.id,
      teamId: 'team_lead',
      key: 'LEAD',
      number: 1,
    })
    workStructureRepo.listWorkflowStates.mockResolvedValue([state])

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Team workflow',
    })
    expect(result.error).toBeNull()
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        teamId: 'team_lead',
        workflowStateId: state.id,
        status: state.key,
      })
    )
  })

  it('creates an eligible Issue in the Team triage state', async () => {
    const state = {
      ...todoState,
      id: 'wfs_triage',
      key: 'review',
      category: 'triage',
    }
    txMock.allocateIssueNumber.mockResolvedValueOnce({
      projectId: mockProjectRow.id,
      teamId: 'team_lead',
      key: 'LEAD',
      number: 1,
    })
    repository.getTriageSettings.mockResolvedValueOnce({
      triageEnabled: true,
      triageApiEnabled: false,
    } as never)
    repository.findTriageState.mockResolvedValueOnce(state)
    const result = await service.create(
      'org_test_1',
      {
        projectId: mockProjectRow.id,
        title: 'Imported',
        status: 'todo',
      },
      { createSource: 'import' }
    )
    expect(result.error).toBeNull()
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowStateId: state.id,
        status: state.key,
      })
    )
    expect(triageRepo.upsertEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        teamId: 'team_lead',
        source: 'import',
        tenantId: tenant.id,
      })
    )
  })

  it('credits the authenticated MCP user beside the agent without trusting creator input', async () => {
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_test_1/issues',
      {
        projectId: mockProjectRow.id,
        title: 'Created by the Codex session',
        description: 'Customers lose their filters after a reload.',
        creatorUserId: 'usr_spoof',
      },
      {
        'x-issue-actor-type': 'agent',
        'x-issue-actor-id': 'mcp-client',
        'x-876-agent-session': 'agex_codex',
        'x-actor-user-id': 'usr_actual',
      }
    )
    expect(response.status).toBe(201)
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        creatorUserId: null,
        creatorActorId: 'agex_codex',
        creatorActorType: 'agent',
      })
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'usr_actual',
        actorId: 'agex_codex',
        actorType: 'agent',
        type: 'created',
      })
    )
  })

  it('looks up the delegated Run creator only inside the same organization', async () => {
    repository.findExecutionRunContext.mockResolvedValueOnce({
      runId: 'run_managed',
      createdByUserId: 'usr_run_owner',
    } as never)
    const result = await service.create(
      'org_test_1',
      {
        projectId: mockProjectRow.id,
        title: 'Created by delegated Codex',
      },
      {
        actor: { type: 'agent', id: 'agex_codex' },
        createSource: 'mcp',
        sessionId: 'agex_codex',
        tokenOwnerUserId: null,
      }
    )
    expect(result.error).toBeNull()
    expect(repository.findExecutionRunContext).toHaveBeenCalledWith(
      'org_test_1',
      'agex_codex'
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'usr_run_owner',
        actorId: 'agex_codex',
        actorType: 'agent',
        type: 'created',
      })
    )
  })

  it('passes the MCP source from the create route into triage selection', async () => {
    repository.getTriageSettings.mockResolvedValueOnce({
      triageEnabled: true,
      triageApiEnabled: false,
    } as never)
    repository.findTriageState.mockResolvedValueOnce({
      ...todoState,
      id: 'wfs_triage',
      key: 'review',
      category: 'triage',
    })
    txMock.allocateWorkspaceIssueNumber.mockResolvedValueOnce({
      projectId: null,
      teamId: 'team_platform',
      key: 'PLAT',
      number: 1,
    })
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_test_1/issues',
      {
        teamId: 'team_platform',
        title: 'Agent request',
        description: 'Customers lose their filters after a reload.',
      },
      { 'x-issue-actor-type': 'agent', 'x-issue-actor-id': 'agent1' }
    )
    expect(response.status).toBe(201)
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({ workflowStateId: 'wfs_triage' })
    )
  })

  it('applies source, API configuration and membership rules only when triage is enabled', async () => {
    repository.getTriageSettings.mockResolvedValue({
      triageEnabled: true,
      triageApiEnabled: false,
    } as never)
    repository.findTriageState.mockResolvedValue({
      ...todoState,
      category: 'triage',
    })
    for (const source of ['integration', 'import'] as const)
      expect(
        await service.resolveTriageEntry(
          tenant.id,
          'team',
          { createSource: source },
          true
        )
      ).not.toBeNull()
    expect(
      await service.resolveTriageEntry(
        tenant.id,
        'team',
        { createSource: 'mcp' },
        false
      )
    ).not.toBeNull()
    expect(
      await service.resolveTriageEntry(
        tenant.id,
        'team',
        { createSource: 'mcp' },
        true
      )
    ).toBeNull()
    expect(
      await service.resolveTriageEntry(
        tenant.id,
        'team',
        { createSource: 'api' },
        false
      )
    ).toBeNull()
    repository.getTriageSettings.mockResolvedValue({
      triageEnabled: true,
      triageApiEnabled: true,
    } as never)
    expect(
      await service.resolveTriageEntry(
        tenant.id,
        'team',
        { createSource: 'api' },
        false
      )
    ).not.toBeNull()
    repository.findTriageMember
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'member' })
    expect(
      await service.resolveTriageEntry(
        tenant.id,
        'team',
        { membershipId: 'm1' },
        true
      )
    ).not.toBeNull()
    expect(
      await service.resolveTriageEntry(
        tenant.id,
        'team',
        { membershipId: 'm1' },
        true
      )
    ).toBeNull()
    repository.getTriageSettings.mockResolvedValue(null)
    expect(
      await service.resolveTriageEntry(
        tenant.id,
        'team',
        { createSource: 'import' },
        true
      )
    ).toBeNull()
  })

  it('takes the issue number from the allocation, never from a project row read outside the transaction', async () => {
    txMock.allocateIssueNumber.mockResolvedValueOnce({
      projectId: mockProjectRow.id,
      key: mockProjectRow.key,
      number: 7,
    })

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Allocation is the source of truth',
    })

    expect(result.error).toBeNull()
    expect(result.data?.identifier).toBe('CONSOLE-7')
    expect(result.data?.number).toBe(7)
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({ number: 7, identifier: 'CONSOLE-7' })
    )
  })

  it('creates a workspace Issue without a synthetic triage project', async () => {
    const result = await service.create('org_test_1', {
      title: 'Workspace issue',
    })
    expect(result.error).toBeNull()
    expect(projectsRepo.retrieve).not.toHaveBeenCalled()
    expect(txMock.allocateWorkspaceIssueNumber).toHaveBeenCalledWith(tenant.id)
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: null,
        identifier: 'ISS-1',
        number: 1,
      })
    )
  })

  it('create accepts a project key as well as a project id', async () => {
    const result = await service.create('org_test_1', {
      projectId: 'console',
      title: 'Project key test',
    })

    expect(result.error).toBeNull()
    expect(projectsRepo.retrieveByKey).toHaveBeenCalledWith(
      tenant.id,
      'CONSOLE'
    )
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: mockProjectRow.id,
        identifier: 'CONSOLE-1',
      })
    )
  })

  it('allocates Team identifiers inside the issue transaction when a Project Team is selected', async () => {
    txMock.allocateIssueNumber.mockResolvedValueOnce({
      projectId: mockProjectRow.id,
      teamId: 'team_platform',
      key: 'PLAT',
      number: 23,
    })
    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      teamId: 'team_platform',
      title: 'Team allocated issue',
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      teamId: 'team_platform',
      identifier: 'PLAT-23',
      number: 23,
    })
    expect(txMock.allocateIssueNumber).toHaveBeenCalledWith(
      mockProjectRow.id,
      'team_platform'
    )
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        teamId: 'team_platform',
        identifier: 'PLAT-23',
      })
    )
  })

  it('rejects a Team that is not attached to the selected Project', async () => {
    txMock.allocateIssueNumber.mockResolvedValueOnce(null)
    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      teamId: 'team_elsewhere',
      title: 'Must not allocate',
    })
    expect(result.error?.code).toBe('projects/team-not-in-project')
    expect(txMock.createIssue).not.toHaveBeenCalled()
  })

  it('allocates a projectless Issue from its Team sequence', async () => {
    txMock.allocateWorkspaceIssueNumber.mockResolvedValueOnce({
      projectId: null,
      teamId: 'team_platform',
      key: 'PLAT',
      number: 23,
    })
    const result = await service.create('org_test_1', {
      teamId: 'team_platform',
      title: 'Team inbox issue',
    })
    expect(result.error).toBeNull()
    expect(txMock.allocateWorkspaceIssueNumber).toHaveBeenCalledWith(
      tenant.id,
      'team_platform'
    )
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: null,
        teamId: 'team_platform',
        identifier: 'PLAT-23',
      })
    )
  })

  it('rejects a projectless Issue when its Team cannot be allocated', async () => {
    txMock.allocateWorkspaceIssueNumber.mockResolvedValueOnce(null)
    const result = await service.create('org_test_1', {
      teamId: 'team_missing',
      title: 'Team inbox issue',
    })
    expect(result.error?.code).toBe('projects/team-not-in-project')
    expect(txMock.createIssue).not.toHaveBeenCalled()
  })

  it('create writes a created IssueEvent', async () => {
    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Issue event test',
      creatorUserId: 'usr_creator_1',
    })

    expect(result.error).toBeNull()
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: tenant.id,
        actorUserId: 'usr_creator_1',
        type: 'created',
        fromValue: null,
        toValue: 'CONSOLE-1',
        createdAt: expect.any(BigInt),
      })
    )
  })

  it('create uses configured tenant defaults and priority none', async () => {
    const triageState = { ...todoState, id: 'wfs_triage', key: 'triage' }
    const bugType = { ...taskType, id: 'wit_bug', key: 'bug', name: 'Bug' }
    workStructureRepo.retrieveDefaultWorkflowState.mockResolvedValueOnce(
      triageState
    )
    workStructureRepo.retrieveDefaultWorkItemType.mockResolvedValueOnce(bugType)

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Configured defaults test',
    })

    expect(result.error).toBeNull()
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'triage',
        workflowStateId: 'wfs_triage',
        typeKey: 'bug',
        workItemTypeId: 'wit_bug',
        priority: 'none',
      })
    )
  })

  it('create prefers a project default work item type over the tenant default', async () => {
    const projectDefault = {
      ...taskType,
      id: 'wit_project_bug',
      key: 'bug',
      name: 'Bug',
    }
    projectsRepo.retrieve.mockResolvedValueOnce({
      ...mockProjectRow,
      defaultWorkItemTypeId: projectDefault.id,
    })
    workStructureRepo.retrieveWorkItemType.mockResolvedValueOnce(projectDefault)

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Project type default',
    })

    expect(result.error).toBeNull()
    expect(workStructureRepo.retrieveWorkItemType).toHaveBeenCalledWith(
      tenant.id,
      projectDefault.id
    )
    expect(workStructureRepo.retrieveDefaultWorkItemType).not.toHaveBeenCalled()
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        typeKey: 'bug',
        workItemTypeId: projectDefault.id,
      })
    )
  })

  it('create enforces required applicable custom fields before opening a transaction', async () => {
    workStructureRepo.listCustomFields.mockResolvedValueOnce([
      {
        id: 'cf_environment',
        tenantId: tenant.id,
        key: 'environment',
        label: 'Environment',
        fieldType: 'text',
        options: null,
        required: true,
        description: null,
        position: 0,
        archivedAt: null,
        createdAt: 1787767200n,
        updatedAt: 1787767200n,
        types: [{ typeId: taskType.id }],
      },
    ])

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Missing required field',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/required-custom-field-missing',
      message: 'Complete all required custom fields.',
      httpStatus: 400,
      param: 'environment',
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('create persists custom field values through the same issue transaction', async () => {
    const field = {
      id: 'cf_environment',
      tenantId: tenant.id,
      key: 'environment',
      label: 'Environment',
      fieldType: 'text',
      options: null,
      required: false,
      description: null,
      position: 0,
      archivedAt: null,
      createdAt: 1787767200n,
      updatedAt: 1787767200n,
      types: [{ typeId: taskType.id }],
    }
    workStructureRepo.listCustomFields.mockResolvedValue([field])
    workStructureRepo.retrieveCustomField.mockResolvedValue(field)
    workStructureRepo.upsertCustomFieldValue.mockResolvedValue({
      id: 'cfv_environment',
      tenantId: tenant.id,
      issueId: mockIssueRow.id,
      fieldId: field.id,
      stringValue: 'Production',
      integerValue: null,
      decimalValue: null,
      booleanValue: null,
      dateValue: null,
      selectKey: null,
      selectKeys: [],
      updatedBy: 'usr_creator_1',
      createdAt: 1787767200n,
      updatedAt: 1787767200n,
      field,
    })

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Atomic field write',
      creatorUserId: 'usr_creator_1',
      customFields: [{ fieldId: field.id, value: 'Production' }],
    })

    expect(result.error).toBeNull()
    expect(workStructureRepo.retrieveCustomField).toHaveBeenCalledWith(
      tenant.id,
      field.id,
      txMock.transactionClient
    )
    expect(workStructureRepo.upsertCustomFieldValue).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: tenant.id,
        fieldId: field.id,
        stringValue: 'Production',
      }),
      txMock.transactionClient
    )
  })

  it('create returns projects/project-not-found for an unknown project', async () => {
    projectsRepo.retrieve.mockResolvedValue(null)
    projectsRepo.retrieveByKey.mockResolvedValue(null)

    const result = await service.create('org_test_1', {
      projectId: 'prj_nonexistent',
      title: 'Missing project issue',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/project-not-found',
      message: 'The project could not be found.',
      httpStatus: 404,
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('retrieve resolves an iss_-prefixed ref by id', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)

    const result = await service.retrieve('org_test_1', 'iss_test_1')

    expect(result.error).toBeNull()
    expect(result.data?.id).toBe('iss_test_1')
    expect(repository.retrieve).toHaveBeenCalledWith(tenant.id, 'iss_test_1')
    expect(repository.retrieveByIdentifier).not.toHaveBeenCalled()
  })

  it('retrieve resolves CONSOLE-12 by identifier, case-insensitively', async () => {
    repository.retrieveByIdentifier.mockResolvedValue({
      ...mockIssueRow,
      identifier: 'CONSOLE-12',
    })

    const result = await service.retrieve('org_test_1', 'console-12')

    expect(result.error).toBeNull()
    expect(result.data?.identifier).toBe('CONSOLE-12')
    expect(repository.retrieveByIdentifier).toHaveBeenCalledWith(
      tenant.id,
      'CONSOLE-12'
    )
    expect(repository.retrieve).not.toHaveBeenCalled()
  })

  it('retrieve returns projects/issue-not-found for an issue in another tenant (assert the complete error object)', async () => {
    repository.retrieve.mockResolvedValue(null)

    const result = await service.retrieve('org_test_1', 'iss_other_tenant')

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/issue-not-found',
      message: 'The issue could not be found.',
      httpStatus: 404,
    })
    expect(repository.retrieve).toHaveBeenCalledWith(
      tenant.id,
      'iss_other_tenant'
    )
  })

  it('list defaults order to updated and limit to 25', async () => {
    repository.list.mockResolvedValue([])
    repository.count.mockResolvedValue(0)

    const result = await service.list('org_test_1', {})

    expect(result.error).toBeNull()
    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ order: 'updated', limit: 25 })
    )
  })

  it('list caps limit at 100', async () => {
    repository.list.mockResolvedValue([])
    repository.count.mockResolvedValue(0)

    const result = await service.list('org_test_1', { limit: 500 })

    expect(result.error).toBeNull()
    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ limit: 100 })
    )
  })

  it('list applies updated_since as updatedAt >= value', async () => {
    repository.list.mockResolvedValue([])
    repository.count.mockResolvedValue(0)

    const result = await service.list('org_test_1', {
      updated_since: 1787767200,
    })

    expect(result.error).toBeNull()
    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ updatedSince: 1787767200 })
    )
  })

  it('list parses a comma-separated status into an in filter', async () => {
    repository.list.mockResolvedValue([])
    repository.count.mockResolvedValue(0)

    const result = await service.list('org_test_1', {
      status: 'todo,in-progress',
    })

    expect(result.error).toBeNull()
    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ status: ['todo', 'in-progress'] })
    )
  })

  it('list treats assignee=none as "no assignee"', async () => {
    repository.list.mockResolvedValue([])
    repository.count.mockResolvedValue(0)

    const result = await service.list('org_test_1', { assignee: 'none' })

    expect(result.error).toBeNull()
    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ assignee: 'none' })
    )
  })

  it('list treats parent=none as "top level only"', async () => {
    repository.list.mockResolvedValue([])
    repository.count.mockResolvedValue(0)

    const result = await service.list('org_test_1', { parent: 'none' })

    expect(result.error).toBeNull()
    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ parent: 'none' })
    )
  })

  it('list excludes soft-deleted issues by default', async () => {
    repository.list.mockResolvedValue([])
    repository.count.mockResolvedValue(0)

    const result = await service.list('org_test_1', {})

    expect(result.error).toBeNull()
    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ includeDeleted: false })
    )
  })

  it('list scopes by tenantId (assert the exact repository call arguments)', async () => {
    repository.list.mockResolvedValue([mockIssueRow])
    repository.count.mockResolvedValue(1)

    const result = await service.list('org_test_1', {})

    expect(result.error).toBeNull()
    expect(repository.list).toHaveBeenCalledWith(tenant.id, {
      github: undefined,
      workKind: undefined,
      creator: undefined,
      includeArchived: false,
      project: undefined,
      goalId: undefined,
      typeKey: undefined,
      status: undefined,
      priority: undefined,
      assignee: undefined,
      label: undefined,
      parent: undefined,
      q: undefined,
      updatedSince: undefined,
      includeDeleted: false,
      order: 'updated',
      limit: 25,
      startingAfter: undefined,
      endingBefore: undefined,
      readableTeamIds: undefined,
    })
  })

  it('passes Team read scope into both list pagination and count queries', async () => {
    repository.list.mockResolvedValue([])
    repository.count.mockResolvedValue(0)
    const readableTeamIds = ['team-readable']

    await service.list('org_test_1', {}, readableTeamIds)

    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ readableTeamIds })
    )
    expect(repository.count).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ readableTeamIds })
    )
  })

  it('a local description edit clears the external description provenance', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      description: 'From GitHub',
      descriptionProvenance: 'untrusted-external',
    })
    const result = await service.update('org_test_1', mockIssueRow.id, {
      description: 'Rewritten locally',
    })
    expect(result.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({
        description: 'Rewritten locally',
        descriptionProvenance: null,
      })
    )
  })

  it('persists progress on the Issue write path, preserving explicit zero and null', async () => {
    for (const percentComplete of [0, 62, null]) {
      txMock.updateIssue.mockClear()
      const result = await service.update('org_test_1', mockIssueRow.id, {
        percentComplete,
      })
      expect(result.error).toBeNull()
      expect(txMock.updateIssue).toHaveBeenCalledWith(
        mockIssueRow.id,
        expect.objectContaining({ percentComplete })
      )
    }
  })

  it('update to in-progress sets startedAt only when it was null', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      status: 'todo',
      startedAt: null,
    })

    const resultNull = await service.update('org_test_1', mockIssueRow.id, {
      status: 'in-progress',
    })

    expect(resultNull.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({
        status: 'in-progress',
        startedAt: expect.any(BigInt),
      })
    )

    txMock.updateIssue.mockClear()
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      status: 'todo',
      startedAt: 1787767200n,
    })

    const resultNotNull = await service.update('org_test_1', mockIssueRow.id, {
      status: 'in-progress',
    })

    expect(resultNotNull.error).toBeNull()
    expect(txMock.updateIssue.mock.calls[0][1].startedAt).toBeUndefined()
  })

  it('identifies an unknown status and lists configured keys', async () => {
    workStructureRepo.retrieveWorkflowStateByKey.mockResolvedValueOnce(null)
    workStructureRepo.listWorkflowStates.mockResolvedValue([todoState])
    const result = await service.update('org_test_1', mockIssueRow.id, {
      status: 'in_review',
    })
    expect(result.error).toMatchObject({
      code: 'projects/workflow-state-not-found',
      param: 'status',
      description: expect.stringContaining(todoState.key),
    })
  })

  it('rejects a tenant status that is absent from a customized Team workflow', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, teamId: 'team_1' })
    workStructureRepo.listWorkflowStates.mockResolvedValue([
      { ...todoState, id: 'wfs_review', key: 'review' },
    ])
    const result = await service.update('org_test_1', mockIssueRow.id, {
      status: 'todo',
    })
    expect(result.error).toMatchObject({
      code: 'projects/workflow-state-invalid-for-team',
      param: 'status',
      httpStatus: 400,
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('returns a 400 for a status outside the Team workflow', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, teamId: 'team_1' })
    workStructureRepo.listWorkflowStates.mockResolvedValue([
      { ...todoState, id: 'wfs_review', key: 'review' },
    ])
    const response = await requestJson(
      'PATCH',
      `/v1/organizations/org_test_1/issues/${mockIssueRow.id}`,
      { status: 'todo' }
    )
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe(
      'projects/workflow-state-invalid-for-team'
    )
  })

  it('update to done sets completedAt and clears canceledAt', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      status: 'in-progress',
      canceledAt: 1787767200n,
      completedAt: null,
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      status: 'done',
    })

    expect(result.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({
        status: 'done',
        completedAt: expect.any(BigInt),
        canceledAt: null,
      })
    )
  })

  it('keeps the completion time and writes no closed event between completed states', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      status: 'done',
      completedAt: 1787767200n,
    })
    workStructureRepo.retrieveWorkflowStateByKey.mockImplementation(
      async (_tenantId: string, key: string) => ({
        ...todoState,
        key,
        category: 'completed',
      })
    )

    const result = await service.update('org_test_1', mockIssueRow.id, {
      status: 'shipped',
    })

    expect(result.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({
        status: 'shipped',
        completedAt: 1787767200n,
        canceledAt: null,
      })
    )
    expect(txMock.createEvent.mock.calls.map(([event]) => event.type)).toEqual([
      'status-changed',
    ])
  })

  it('sets a new completion time and closed event when a reopened Issue closes again', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      status: 'done',
      completedAt: 1787767200n,
    })
    await service.update('org_test_1', mockIssueRow.id, { status: 'todo' })
    expect(txMock.updateIssue.mock.calls[0]?.[1].completedAt).toBeNull()

    txMock.updateIssue.mockClear()
    txMock.createEvent.mockClear()
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, status: 'todo' })
    const result = await service.update('org_test_1', mockIssueRow.id, {
      status: 'done',
    })

    expect(result.error).toBeNull()
    expect(txMock.updateIssue.mock.calls[0]?.[1].completedAt).toBeGreaterThan(
      1787767200n
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'closed', toValue: 'done' })
    )
  })

  it('leaves the completion time alone when only the title changes', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      status: 'done',
      completedAt: 1787767200n,
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      title: 'Renamed',
    })

    expect(result.error).toBeNull()
    expect(txMock.updateIssue.mock.calls[0]?.[1].completedAt).toBeUndefined()
    expect(txMock.createEvent.mock.calls.map(([event]) => event.type)).toEqual([
      'title-changed',
    ])
  })

  it('update writes one event per changed field and no events when nothing changed', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)

    const resultWithChanges = await service.update(
      'org_test_1',
      mockIssueRow.id,
      { status: 'in-review', priority: 'high' }
    )

    expect(resultWithChanges.error).toBeNull()
    expect(txMock.createEvent).toHaveBeenCalledTimes(2)
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'status-changed',
        fromValue: 'todo',
        toValue: 'in-review',
      })
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'priority-changed',
        fromValue: 'none',
        toValue: 'high',
      })
    )

    txMock.createEvent.mockClear()
    repository.retrieve.mockResolvedValue(mockIssueRow)

    const resultNoChanges = await service.update(
      'org_test_1',
      mockIssueRow.id,
      { status: 'todo', title: mockIssueRow.title }
    )

    expect(resultNoChanges.error).toBeNull()
    expect(txMock.createEvent).not.toHaveBeenCalled()
  })

  it.each(['strict', 'advisory'] as const)(
    '%s mode handles a new planned dependency conflict',
    async (mode) => {
      repository.retrieve.mockResolvedValue({
        ...mockIssueRow,
        plannedStartDate: 1_800_000_000n,
      })
      repository.readDependencyDateChecks.mockResolvedValue({
        mode,
        edges: [
          {
            type: 'finish-to-start',
            lagMinutes: 0,
            predecessorIssueId: 'iss_linked',
            predecessor: { plannedFinishDate: 1_800_000_000n },
            successor: { plannedStartDate: 1_800_000_000n },
          },
        ],
      })

      const preferences =
        await import('../../preferences/preferences.service.js')
      const retrieve = vi.spyOn(preferences, 'retrieve').mockResolvedValue({
        key: 'planning.enforceProjectDateBoundaries',
        value: false,
        source: 'project',
        enforced: false,
        sourceScopeId: mockIssueRow.projectId,
        revision: 1,
        lockedBy: null,
      })
      try {
        const result = await service.update('org_test_1', mockIssueRow.id, {
          plannedStartDate: 1_799_913_600,
        })

        expect(repository.readDependencyDateChecks).toHaveBeenCalledWith(
          txMock.transactionClient,
          {
            tenantId: tenant.id,
            projectId: mockIssueRow.projectId,
            issueId: mockIssueRow.id,
            teamId: null,
          }
        )
        if (mode === 'strict') {
          expect(result.error).toMatchObject({
            code: 'projects/issue-dependency-date-conflict',
            httpStatus: 409,
          })
          expect(txMock.updateIssue).not.toHaveBeenCalled()
          expect(txMock.createEvent).not.toHaveBeenCalled()
        } else {
          expect(result.error).toBeNull()
          expect(result.data).toMatchObject({
            scheduleWarning: 'dependency-date-conflict',
          })
          expect(txMock.updateIssue).toHaveBeenCalledTimes(1)
        }
        expect(JSON.stringify(result)).not.toContain('iss_linked')
      } finally {
        retrieve.mockRestore()
      }
    }
  )

  it('update rejects a stale expectedRevision with a 409 conflict and writes nothing', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, revision: 4 })

    const result = await service.update(
      'org_test_1',
      mockIssueRow.id,
      { title: 'Stale title', expectedRevision: 3 },
      { actor: { type: 'agent', id: 'codex' } }
    )

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/issue-revision-conflict',
      message:
        'The issue changed since it was read. Reload it and retry with the current revision.',
      httpStatus: 409,
      param: 'expectedRevision',
      description: 'Expected revision 3 but the current revision is 4.',
      details: { expectedRevision: 3, currentRevision: 4 },
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
    expect(txMock.createEvent).not.toHaveBeenCalled()
  })

  it('update accepts the current expectedRevision and never persists it', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, revision: 2 })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      title: 'Current revision',
      expectedRevision: 2,
    })

    expect(result.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({ title: 'Current revision' })
    )
    expect(txMock.updateIssue.mock.calls[0][1]).not.toHaveProperty(
      'expectedRevision'
    )
    expect(automation.appendOutboxEvent).toHaveBeenCalledWith(
      txMock.transactionClient,
      expect.objectContaining({
        payload: expect.objectContaining({ updatedFields: ['title'] }),
      })
    )
  })

  it('update without expectedRevision keeps the unconditional write path', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, revision: 7 })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      title: 'No guard',
    })

    expect(result.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledTimes(1)
  })

  it('moves an Issue between attached Teams without changing its identifier', async () => {
    workStructureRepo.listWorkflowStates.mockImplementation(
      async (_tenantId, teamId) => (teamId ? [] : [todoState])
    )
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      teamId: 'team_source',
      cycleId: 'cyc_source',
    })
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_source',
      teamId: 'team_source',
    })
    const result = await service.update('org_test_1', mockIssueRow.id, {
      teamId: 'team_destination',
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      teamId: 'team_destination',
      identifier: mockIssueRow.identifier,
    })
    expect(txMock.teamIsActiveOnProject).toHaveBeenCalledWith(
      mockIssueRow.projectId,
      'team_destination'
    )
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({ teamId: 'team_destination', cycleId: null })
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'issue.team_changed',
        fromValue: 'team_source',
        toValue: 'team_destination',
        metadata: expect.objectContaining({
          fromTeamId: 'team_source',
          toTeamId: 'team_destination',
          statusBefore: mockIssueRow.status,
          statusAfter: mockIssueRow.status,
          workflowStateIdBefore: mockIssueRow.workflowStateId,
          workflowStateIdAfter: todoState.id,
          workflowStateMapping: 'same-key',
          projectBefore: mockIssueRow.projectId,
          projectAfter: mockIssueRow.projectId,
          removedLabels: [],
        }),
      })
    )
  })

  it('rejects a move when the destination Team is not attached to the Project', async () => {
    workStructureRepo.listWorkflowStates.mockImplementation(
      async (_tenantId, teamId) => (teamId ? [] : [todoState])
    )
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      teamId: 'team_source',
    })
    txMock.teamIsActiveOnProject.mockResolvedValue(false)
    const result = await service.update('org_test_1', mockIssueRow.id, {
      teamId: 'team_destination',
    })
    expect(result.error?.code).toBe('projects/team-not-in-project')
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('maps a transferred Issue to a state in the same category', async () => {
    const source = { ...todoState, id: 'wfs_source', key: 'todo' }
    const destination = { ...todoState, id: 'wfs_target', key: 'ready' }
    workStructureRepo.listWorkflowStates.mockImplementation(
      async (_tenantId, teamId) =>
        teamId === 'team_source'
          ? [source]
          : teamId === 'team_destination'
            ? [destination]
            : [todoState]
    )
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      workflowStateId: source.id,
      teamId: 'team_source',
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      teamId: 'team_destination',
    })
    expect(result.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({
        workflowStateId: destination.id,
        status: destination.key,
      })
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'issue.team_changed',
        metadata: expect.objectContaining({
          workflowStateIdBefore: source.id,
          workflowStateIdAfter: destination.id,
          statusBefore: source.key,
          statusAfter: destination.key,
        }),
      })
    )
  })

  it('falls back to the category default, then the target default, on transfer', async () => {
    const started = {
      ...todoState,
      id: 'wfs_src_started',
      key: 'doing',
      category: 'started',
      isDefault: false,
    }
    const targetBacklog = {
      ...todoState,
      id: 'wfs_t_backlog',
      key: 'backlog',
      category: 'backlog',
      isDefault: true,
    }
    const targetStarted = {
      ...todoState,
      id: 'wfs_t_started',
      key: 'building',
      category: 'started',
      isDefault: true,
    }
    const run = async (target: (typeof targetBacklog)[]) => {
      txMock.updateIssue.mockClear()
      txMock.createEvent.mockClear()
      workStructureRepo.listWorkflowStates.mockImplementation(
        async (_tenantId, teamId) =>
          teamId === 'team_source'
            ? [started]
            : teamId === 'team_destination'
              ? target
              : [todoState]
      )
      repository.retrieve.mockResolvedValue({
        ...mockIssueRow,
        status: 'doing',
        workflowStateId: started.id,
        teamId: 'team_source',
      })
      return service.update('org_test_1', mockIssueRow.id, {
        teamId: 'team_destination',
      })
    }
    expect((await run([targetBacklog, targetStarted])).error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({
        workflowStateId: targetStarted.id,
        status: 'building',
      })
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'issue.team_changed',
        metadata: expect.objectContaining({
          workflowStateMapping: 'same-category',
        }),
      })
    )
    expect((await run([targetBacklog])).error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({
        workflowStateId: targetBacklog.id,
        status: 'backlog',
      })
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'issue.team_changed',
        metadata: expect.objectContaining({
          workflowStateMapping: 'target-default',
        }),
      })
    )
  })

  it('records the state ID mapping even when the status key is unchanged', async () => {
    const source = { ...todoState, id: 'wfs_source' }
    const destination = { ...todoState, id: 'wfs_destination' }
    workStructureRepo.listWorkflowStates.mockImplementation(
      async (_tenantId, teamId) =>
        teamId === 'team_source'
          ? [source]
          : teamId === 'team_destination'
            ? [destination]
            : [todoState]
    )
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      workflowStateId: source.id,
      teamId: 'team_source',
    })
    const result = await service.update('org_test_1', mockIssueRow.id, {
      teamId: 'team_destination',
    })
    expect(result.error).toBeNull()
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'issue.team_changed',
        metadata: expect.objectContaining({
          workflowStateIdBefore: source.id,
          workflowStateIdAfter: destination.id,
        }),
      })
    )
  })

  it('update persists custom field values through the same transaction', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)
    const field = {
      id: 'cf_environment',
      tenantId: tenant.id,
      key: 'environment',
      label: 'Environment',
      fieldType: 'text',
      options: null,
      required: false,
      description: null,
      position: 0,
      archivedAt: null,
      createdAt: 1787767200n,
      updatedAt: 1787767200n,
      types: [{ typeId: taskType.id }],
    }
    workStructureRepo.listCustomFields.mockResolvedValue([field])
    workStructureRepo.retrieveCustomField.mockResolvedValue(field)
    workStructureRepo.upsertCustomFieldValue.mockResolvedValue({
      id: 'cfv_environment',
      tenantId: tenant.id,
      issueId: mockIssueRow.id,
      fieldId: field.id,
      stringValue: 'Staging',
      integerValue: null,
      decimalValue: null,
      booleanValue: null,
      dateValue: null,
      selectKey: null,
      selectKeys: [],
      updatedBy: 'usr_editor',
      createdAt: 1787767200n,
      updatedAt: 1787767200n,
      field,
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      actorUserId: 'usr_editor',
      customFields: [{ fieldId: field.id, value: 'Staging' }],
    })

    expect(result.error).toBeNull()
    expect(workStructureRepo.upsertCustomFieldValue).toHaveBeenCalledWith(
      expect.objectContaining({
        issueId: mockIssueRow.id,
        stringValue: 'Staging',
      }),
      txMock.transactionClient
    )
  })

  it('does not move an Issue with an unchanged date outside an enforcing destination', async () => {
    const destination = {
      ...mockProjectRow,
      id: 'prj_date_target',
      key: 'DATES',
      startDate: 86400n,
      startDatePrecision: 'day',
    }
    projectsRepo.retrieve.mockResolvedValueOnce(destination)
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      plannedFinishDate: 0n,
    })
    const preferences = await import('../../preferences/preferences.service.js')
    const retrieve = vi.spyOn(preferences, 'retrieve').mockResolvedValueOnce({
      key: 'planning.enforceProjectDateBoundaries',
      value: true,
      source: 'project',
      enforced: true,
      sourceScopeId: destination.id,
      revision: 1,
      lockedBy: null,
    })
    try {
      const result = await service.update('org_test_1', mockIssueRow.id, {
        projectId: destination.id,
      })
      expect(result.error).toMatchObject({
        code: 'projects/invalid-request',
        param: 'plannedFinishDate',
      })
      expect(txMock.allocateIssueNumber).not.toHaveBeenCalled()
      expect(txMock.updateIssue).not.toHaveBeenCalled()
    } finally {
      retrieve.mockRestore()
    }
  })

  it('rejects project moves that would silently drop an existing Goal before allocating a number', async () => {
    const target = { ...mockProjectRow, id: 'prj_beta_2', key: 'BETA' }
    projectsRepo.retrieve.mockImplementation(
      async (_tenantId: string, id: string) =>
        id === target.id ? target : mockProjectRow
    )
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      goalId: 'ms_original',
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      projectId: target.id,
    })
    expect(result.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'goalId',
      message: expect.stringContaining('explicitly clear'),
    })
    expect(txMock.allocateIssueNumber).not.toHaveBeenCalled()
    expect(txMock.recordIdentifierAlias).not.toHaveBeenCalled()
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('moving an issue to another project allocates the target project key and preserves the old key as an alias', async () => {
    const targetProject2 = {
      ...mockProjectRow,
      id: 'prj_beta_2',
      key: 'BETA',
      name: 'Beta Project',
    }
    projectsRepo.retrieve.mockImplementation(
      async (_tenantId: string, id: string) =>
        id === targetProject2.id ? targetProject2 : mockProjectRow
    )
    repository.retrieve.mockResolvedValue(mockIssueRow)
    txMock.allocateIssueNumber.mockResolvedValueOnce({
      projectId: targetProject2.id,
      key: 'BETA',
      number: 1,
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      projectId: targetProject2.id,
    })

    expect(result.error).toBeNull()
    expect(result.data?.identifier).toBe('BETA-1')
    expect(result.data?.number).toBe(1)
    expect(txMock.allocateIssueNumber).toHaveBeenCalledWith(
      targetProject2.id,
      undefined
    )
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({
        projectId: targetProject2.id,
        number: 1,
        identifier: 'BETA-1',
      })
    )
    expect(txMock.recordIdentifierAlias).toHaveBeenCalledWith(
      tenant.id,
      mockIssueRow.id,
      'CONSOLE-1',
      expect.any(BigInt)
    )
    expect(txMock.recordIdentifierAlias).toHaveBeenCalledWith(
      tenant.id,
      mockIssueRow.id,
      'BETA-1',
      expect.any(BigInt)
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'identifier-changed',
        fromValue: 'CONSOLE-1',
        toValue: 'BETA-1',
      })
    )
    expect(txMock.syncProjectIssueNumber).toHaveBeenCalledWith(
      tenant.id,
      targetProject2.id
    )
  })

  it('delete soft-deletes by default and hard-deletes when DELETION_MODE === "hard"', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)

    const resultSoft = await service.remove('org_test_1', mockIssueRow.id)

    expect(resultSoft.error).toBeNull()
    expect(resultSoft.data).toEqual({
      object: 'projects.issue',
      id: mockIssueRow.id,
      deleted: true,
    })
    expect(repository.deleteIssueWithActivity).toHaveBeenCalledWith(
      tenant.id,
      mockIssueRow.id,
      expect.any(BigInt),
      false,
      expect.objectContaining({ actorType: 'system' })
    )
    expect(repository.hardDelete).not.toHaveBeenCalled()

    process.env.DELETION_MODE = 'hard'
    repository.softDelete.mockClear()
    repository.hardDelete.mockClear()

    const resultHard = await service.remove('org_test_1', mockIssueRow.id)

    expect(resultHard.error).toBeNull()
    expect(resultHard.data).toEqual({
      object: 'projects.issue',
      id: mockIssueRow.id,
      deleted: true,
    })
    expect(repository.deleteIssueWithActivity).toHaveBeenCalledWith(
      tenant.id,
      mockIssueRow.id,
      expect.any(BigInt),
      true,
      expect.objectContaining({ actorType: 'system' })
    )
    expect(repository.softDelete).not.toHaveBeenCalled()
  })

  it('update of an unknown issue returns projects/issue-not-found', async () => {
    repository.retrieve.mockResolvedValue(null)

    const result = await service.update('org_test_1', 'iss_missing', {
      title: 'New title',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/issue-not-found',
      message: 'The issue could not be found.',
      httpStatus: 404,
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('list events returns issue events newest first', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)
    repository.listEvents.mockResolvedValue([mockIssueEventRow])

    const result = await service.listEvents('org_test_1', mockIssueRow.id)

    expect(result.error).toBeNull()
    expect(result.data).toEqual([
      {
        object: 'projects.issue-event',
        actorType: 'user',
        actorId: 'usr_creator_1',
        id: mockIssueEventRow.id,
        issueId: mockIssueRow.id,
        actorUserId: 'usr_creator_1',
        type: 'created',
        fromValue: null,
        toValue: 'CONSOLE-1',
        createdAt: 1787767200,
      },
    ])
    expect(repository.listEvents).toHaveBeenCalledWith(
      tenant.id,
      mockIssueRow.id
    )
  })

  it('GET /v1/organizations/:organizationId/issues returns platform list envelope', async () => {
    repository.list.mockResolvedValue([mockIssueRow])
    repository.count.mockResolvedValue(1)

    const response = await requestJson(
      'GET',
      '/v1/organizations/org_test_1/issues'
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      data: {
        object: 'list',
        data: [
          {
            object: 'projects.issue',
            archivedAt: null,
            creatorActorType: 'user',
            descriptionProvenance: null,
            creatorActorId: 'usr_creator_1',
            id: mockIssueRow.id,
            tenantId: tenant.id,
            projectId: mockProjectRow.id,
            projectKey: 'CONSOLE',
            number: 1,
            identifier: 'CONSOLE-1',
            title: 'Test issue title',
            description: 'Test issue description',
            status: 'todo',
            typeKey: 'task',
            workKind: null,
            type: {
              object: 'projects.work-item-type',
              id: 'wit_task_1',
              tenantId: tenant.id,
              key: 'task',
              name: 'Task',
              iconKey: 'check-square',
              color: '#2563eb',
              hierarchyLevel: 1,
              description: null,
              isDefault: true,
              position: 0,
              archivedAt: null,
              createdAt: 1787767200,
              updatedAt: 1787767200,
            },
            state: {
              object: 'projects.workflow-state',
              id: 'wfs_todo_1',
              tenantId: tenant.id,
              key: 'todo',
              name: 'To do',
              category: 'unstarted',
              color: '#64748b',
              description: null,
              isDefault: true,
              position: 0,
              archivedAt: null,
              createdAt: 1787767200,
              updatedAt: 1787767200,
            },
            goal: null,
            taskListId: null,
            cycleId: null,
            releaseId: null,
            introducedInReleaseId: null,
            customFields: [],
            priority: 'none',
            assigneeUserId: null,
            creatorUserId: 'usr_creator_1',
            parentIssueId: null,
            estimate: null,
            dueDate: null,
            plannedStartDate: null,
            plannedFinishDate: null,
            plannedDurationMinutes: null,
            percentComplete: null,
            blocked: false,
            relationCount: 0,
            dependencyCount: 0,
            position: 0,
            revision: 0,
            labels: [],
            commentCount: 0,
            subIssueCount: 0,
            summary: null,
            startedAt: null,
            completedAt: null,
            canceledAt: null,
            createdAt: 1787767200,
            updatedAt: 1787767200,
          },
        ],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_test_1/issues',
      },
      error: null,
    })
  })

  it('GET /v1/organizations/:organizationId/issues rejects a filter that does not decode', async () => {
    repository.list.mockResolvedValue([])
    repository.count.mockResolvedValue(0)

    const response = await requestJson(
      'GET',
      '/v1/organizations/org_test_1/issues?filter=%7Bnot-json'
    )

    expect(response.status).toBe(400)
    expect(response.body).toMatchObject({
      error: { code: 'views/invalid-filter' },
    })
    expect(repository.list).not.toHaveBeenCalled()
  })

  it('DELETE /v1/organizations/:organizationId/issues/:issueRef soft deletes and returns tombstone via HTTP', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)

    const response = await requestJson(
      'DELETE',
      `/v1/organizations/org_test_1/issues/${mockIssueRow.id}`
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      data: {
        object: 'projects.issue',
        id: mockIssueRow.id,
        deleted: true,
      },
      error: null,
    })
  })

  it('rejects unauthorized HTTP requests when the scoped credential is missing or invalid', async () => {
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_test_1/issues',
      undefined,
      { 'x-876-service-token': 'invalid-key' }
    )

    expect(response.status).toBe(401)
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'projects/unauthorized',
        message: 'This request is missing valid credentials.',
      },
    })
    expect(repository.list).not.toHaveBeenCalled()
  })

  it('create persists cycleId when the cycle belongs to the target project', async () => {
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_1',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
    })

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Cycle scoped issue',
      cycleId: 'cyc_1',
    })

    expect(result.error).toBeNull()
    expect(result.data?.cycleId).toBe('cyc_1')
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({ cycleId: 'cyc_1' })
    )
  })

  it('create treats an explicit null cycleId as unassigned', async () => {
    cyclesRepo.retrieveCycle.mockResolvedValue(null)

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Unassigned cycle issue',
      cycleId: null,
    })

    expect(result.error).toBeNull()
    expect(result.data?.cycleId).toBeNull()
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({ cycleId: null })
    )
    expect(cyclesRepo.retrieveCycle).not.toHaveBeenCalled()
  })

  it('rejects a cycle belonging to a different Team when creating an Issue', async () => {
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_other_team',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
      teamId: 'team_other',
    })
    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Wrong Team cycle',
      cycleId: 'cyc_other_team',
    })
    expect(result.error?.code).toBe('projects/cycle-not-found')
    expect(txMock.createIssue).not.toHaveBeenCalled()
  })

  it('rejects a cycle belonging to a different Team when updating an Issue', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      teamId: 'team_one',
    })
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_other_team',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
      teamId: 'team_other',
    })
    const result = await service.update('org_test_1', mockIssueRow.id, {
      cycleId: 'cyc_other_team',
    })
    expect(result.error?.code).toBe('projects/cycle-not-found')
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('rejects a legacy cycle when the Issue Team has cycles enabled', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      teamId: 'team_one',
    })
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_global',
      tenantId: tenant.id,
      projectId: null,
      teamId: null,
    })
    cyclesRepo.isTeamCycleEnabled.mockResolvedValueOnce(true)
    const result = await service.update('org_test_1', mockIssueRow.id, {
      cycleId: 'cyc_global',
    })
    expect(result.error?.code).toBe('projects/cycle-not-found')
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('create returns projects/cycle-not-found for an unknown cycle', async () => {
    cyclesRepo.retrieveCycle.mockResolvedValue(null)

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Unknown cycle issue',
      cycleId: 'cyc_missing',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/cycle-not-found',
      message: 'The cycle could not be found.',
      httpStatus: 404,
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('create returns projects/cycle-not-found when the cycle belongs to another project', async () => {
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_other',
      tenantId: tenant.id,
      projectId: 'prj_beta_2',
    })

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Wrong project cycle issue',
      cycleId: 'cyc_other',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/cycle-not-found',
      message: 'The cycle could not be found.',
      httpStatus: 404,
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('create accepts a global cycle with no project for any project', async () => {
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_global',
      tenantId: tenant.id,
      projectId: null,
    })

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Global cycle issue',
      cycleId: 'cyc_global',
    })

    expect(result.error).toBeNull()
    expect(result.data?.cycleId).toBe('cyc_global')
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({ cycleId: 'cyc_global' })
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'cycle-changed',
        fromValue: null,
        toValue: 'cyc_global',
      })
    )
  })

  it('create returns projects/release-not-found for an unknown release', async () => {
    releasesRepo.retrieveReleaseById.mockResolvedValue(null)

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Unknown release issue',
      releaseId: 'rel_missing',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/release-not-found',
      message: 'The release could not be found.',
      httpStatus: 404,
    })
    expect(txMock.createIssue).not.toHaveBeenCalled()
  })

  it('create returns projects/release-project-mismatch when the release belongs to another project', async () => {
    releasesRepo.retrieveReleaseById.mockResolvedValue({
      id: 'rel_other',
      tenantId: tenant.id,
      projectId: 'prj_other_9',
      name: 'v1.0.0',
    })

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Mismatch release issue',
      releaseId: 'rel_other',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/release-project-mismatch',
      message: 'The release does not belong to the issue project.',
      httpStatus: 400,
    })
    expect(txMock.createIssue).not.toHaveBeenCalled()
  })

  it('create sets releaseId when release matches the project', async () => {
    releasesRepo.retrieveReleaseById.mockResolvedValue({
      id: 'rel_1',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
      name: 'v1.0.0',
    })

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Valid release issue',
      releaseId: 'rel_1',
    })

    expect(result.error).toBeNull()
    expect(result.data?.releaseId).toBe('rel_1')
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({ releaseId: 'rel_1' })
    )
  })

  it('update sets the cycle and persists the new cycleId', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, cycleId: null })
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_1',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      cycleId: 'cyc_1',
    })

    expect(result.error).toBeNull()
    expect(result.data?.cycleId).toBe('cyc_1')
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({ cycleId: 'cyc_1' })
    )
  })

  it('update clears the cycle when cycleId is null', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, cycleId: 'cyc_9' })
    cyclesRepo.retrieveCycle.mockResolvedValue(null)

    const result = await service.update('org_test_1', mockIssueRow.id, {
      cycleId: null,
    })

    expect(result.error).toBeNull()
    expect(result.data?.cycleId).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({ cycleId: null })
    )
    expect(cyclesRepo.retrieveCycle).not.toHaveBeenCalled()
  })

  it('update returns projects/cycle-not-found for an unknown cycle', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)
    cyclesRepo.retrieveCycle.mockResolvedValue(null)

    const result = await service.update('org_test_1', mockIssueRow.id, {
      cycleId: 'cyc_missing',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/cycle-not-found',
      message: 'The cycle could not be found.',
      httpStatus: 404,
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('update returns projects/cycle-not-found when the cycle belongs to another project', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_other',
      tenantId: tenant.id,
      projectId: 'prj_beta_2',
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      cycleId: 'cyc_other',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/cycle-not-found',
      message: 'The cycle could not be found.',
      httpStatus: 404,
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('update writes a cycle-changed event when the cycle changes', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, cycleId: null })
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_1',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      cycleId: 'cyc_1',
    })

    expect(result.error).toBeNull()
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'cycle-changed',
        fromValue: null,
        toValue: 'cyc_1',
      })
    )
  })

  it('update writes no cycle-changed event when the cycle is unchanged', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, cycleId: 'cyc_1' })
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_1',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      cycleId: 'cyc_1',
    })

    expect(result.error).toBeNull()
    expect(txMock.createEvent).not.toHaveBeenCalled()
  })

  it('update returns projects/release-not-found for an unknown release', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)
    releasesRepo.retrieveReleaseById.mockResolvedValue(null)

    const result = await service.update('org_test_1', mockIssueRow.id, {
      releaseId: 'rel_missing',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/release-not-found',
      message: 'The release could not be found.',
      httpStatus: 404,
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('update returns projects/release-project-mismatch when the release belongs to another project', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)
    releasesRepo.retrieveReleaseById.mockResolvedValue({
      id: 'rel_other',
      tenantId: tenant.id,
      projectId: 'prj_other_9',
      name: 'v1.0.0',
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      releaseId: 'rel_other',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/release-project-mismatch',
      message: 'The release does not belong to the issue project.',
      httpStatus: 400,
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  // Regression: PROJ-1477, another-project Goal was reported as not found.
  it('create returns projects/goal-in-another-project when the Goal belongs to another project', async () => {
    workStructureRepo.retrieveGoal.mockResolvedValue({
      id: 'goal_other',
      tenantId: tenant.id,
      projectId: 'prj_other_9',
    })

    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Wrong project goal issue',
      goalId: 'goal_other',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/goal-in-another-project',
      message:
        "This Goal belongs to another project. Choose a Goal of the Issue's own project, or leave it out.",
      httpStatus: 422,
    })
    expect(txMock.createIssue).not.toHaveBeenCalled()
  })

  it('create keeps projects/goal-not-found for an unknown Goal', async () => {
    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Unknown goal issue',
      goalId: 'goal_missing',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/goal-not-found',
      message: 'The goal could not be found.',
      httpStatus: 404,
    })
    expect(txMock.createIssue).not.toHaveBeenCalled()
  })

  it('update returns projects/goal-in-another-project without changing the Issue', async () => {
    const existing = { ...mockIssueRow, goalId: null }
    repository.retrieve.mockResolvedValue(existing)
    workStructureRepo.retrieveGoal.mockResolvedValue({
      id: 'goal_other',
      tenantId: tenant.id,
      projectId: 'prj_other_9',
    })

    const result = await service.update('org_test_1', existing.id, {
      goalId: 'goal_other',
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/goal-in-another-project',
      message:
        "This Goal belongs to another project. Choose a Goal of the Issue's own project, or leave it out.",
      httpStatus: 422,
    })
    expect(repository.retrieve).toHaveBeenCalledWith(tenant.id, existing.id)
    expect(repository.transaction).not.toHaveBeenCalled()
    expect(txMock.updateIssue).not.toHaveBeenCalled()
    expect(txMock.createEvent).not.toHaveBeenCalled()
  })

  it('update sets releaseId and writes release-changed event', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, releaseId: null })
    releasesRepo.retrieveReleaseById.mockResolvedValue({
      id: 'rel_1',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
      name: 'v1.0.0',
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      releaseId: 'rel_1',
    })

    expect(result.error).toBeNull()
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'release-changed',
        fromValue: null,
        toValue: 'rel_1',
      })
    )
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({ releaseId: 'rel_1' })
    )
  })

  it('update accepts introducedInReleaseId from any project and writes introduced-in-release-changed event', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      introducedInReleaseId: null,
    })
    releasesRepo.retrieveReleaseById.mockResolvedValue({
      id: 'rel_other',
      tenantId: tenant.id,
      projectId: 'prj_other',
      name: 'v2.0.0',
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      introducedInReleaseId: 'rel_other',
    })

    expect(result.error).toBeNull()
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'introduced-in-release-changed',
        fromValue: null,
        toValue: 'rel_other',
      })
    )
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({ introducedInReleaseId: 'rel_other' })
    )
  })

  it('POST /v1/organizations/:organizationId/issues accepts cycleId and exposes it in the serializer', async () => {
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_1',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
    })

    const response = await requestJson(
      'POST',
      '/v1/organizations/org_test_1/issues',
      {
        projectId: mockProjectRow.id,
        title: 'HTTP cycle issue',
        cycleId: 'cyc_1',
      }
    )

    expect(response.status).toBe(201)
    expect(response.body.error).toBeNull()
    expect(response.body.data.object).toBe('projects.issue')
    expect(response.body.data.cycleId).toBe('cyc_1')
    expect(response.body.data.taskListId).toBeNull()
  })

  it('create persists workKind and serializes it on the issue', async () => {
    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Cleanup issue',
      workKind: 'cleanup',
    })

    expect(result.error).toBeNull()
    expect(result.data?.workKind).toBe('cleanup')
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({ workKind: 'cleanup' })
    )
  })

  it('create leaves workKind null when unclassified', async () => {
    const result = await service.create('org_test_1', {
      projectId: mockProjectRow.id,
      title: 'Generic task',
    })

    expect(result.error).toBeNull()
    expect(result.data?.workKind).toBeNull()
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({ workKind: null })
    )
  })

  it('update sets workKind and writes a work-kind-changed event', async () => {
    repository.retrieve.mockResolvedValue({ ...mockIssueRow, workKind: null })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      workKind: 'refactor',
    })

    expect(result.error).toBeNull()
    expect(result.data?.workKind).toBe('refactor')
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      mockIssueRow.id,
      expect.objectContaining({ workKind: 'refactor' })
    )
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'work-kind-changed',
        fromValue: null,
        toValue: 'refactor',
      })
    )
  })

  it('update writes no work-kind-changed event when the kind is unchanged', async () => {
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      workKind: 'testing',
    })

    const result = await service.update('org_test_1', mockIssueRow.id, {
      workKind: 'testing',
    })

    expect(result.error).toBeNull()
    expect(txMock.createEvent).not.toHaveBeenCalled()
  })

  it('list parses a comma-separated workKind into an in filter', async () => {
    repository.list.mockResolvedValue([])
    repository.count.mockResolvedValue(0)

    const result = await service.list('org_test_1', {
      workKind: 'security,migration',
    })

    expect(result.error).toBeNull()
    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ workKind: ['security', 'migration'] })
    )
    expect(repository.count).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ workKind: ['security', 'migration'] })
    )
  })

  it('POST /v1/organizations/:organizationId/issues accepts workKind and rejects unknown kinds', async () => {
    const created = await requestJson(
      'POST',
      '/v1/organizations/org_test_1/issues',
      {
        projectId: mockProjectRow.id,
        title: 'HTTP work kind issue',
        workKind: 'documentation',
      }
    )

    expect(created.status).toBe(201)
    expect(created.body.error).toBeNull()
    expect(created.body.data.workKind).toBe('documentation')

    const rejected = await requestJson(
      'POST',
      '/v1/organizations/org_test_1/issues',
      {
        projectId: mockProjectRow.id,
        title: 'HTTP invalid kind issue',
        workKind: 'something-new',
      }
    )

    expect(rejected.status).toBe(400)
    expect(rejected.body.data).toBeNull()
    expect(rejected.body.error.code).toBe('projects/invalid-request')
  })

  it('rejects an issue as its own parent with a specific error', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)

    const result = await service.update('org_test_1', mockIssueRow.id, {
      parentIssueId: mockIssueRow.id,
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/issue-parent-self',
      httpStatus: 422,
    })
    expect(repository.transaction).not.toHaveBeenCalled()
  })

  it('reports a missing parent with a specific error', async () => {
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) =>
        id === mockIssueRow.id ? mockIssueRow : null
    )

    const result = await service.update('org_test_1', mockIssueRow.id, {
      parentIssueId: 'iss_missing_parent',
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/issue-parent-not-found',
      httpStatus: 422,
    })
  })

  it('reports an archived parent as not available', async () => {
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) =>
        id === mockIssueRow.id
          ? mockIssueRow
          : {
              ...mockIssueRow,
              id,
              identifier: 'CONSOLE-99',
              archivedAt: 1787767200n,
            }
    )

    const result = await service.update('org_test_1', mockIssueRow.id, {
      parentIssueId: 'iss_archived_parent',
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/issue-parent-not-found',
      httpStatus: 422,
    })
  })

  it('rejects a parent that is not higher in the hierarchy', async () => {
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) =>
        id === mockIssueRow.id
          ? mockIssueRow
          : { ...mockIssueRow, id, identifier: 'CONSOLE-77', typeKey: 'task' }
    )

    const result = await service.update('org_test_1', mockIssueRow.id, {
      parentIssueId: 'iss_same_level_parent',
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/issue-parent-type-invalid',
      httpStatus: 422,
      param: 'parentIssue',
      message:
        'parentIssue must have a higher hierarchy level than the child issue.',
    })
  })

  it('rejects a parent that belongs to another Team', async () => {
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) =>
        id === mockIssueRow.id
          ? { ...mockIssueRow, teamId: 'team_child' }
          : {
              ...mockIssueRow,
              id,
              identifier: 'CONSOLE-77',
              typeKey: 'epic',
              teamId: 'team_parent',
            }
    )
    workStructureRepo.retrieveWorkItemTypeByKey.mockImplementation(
      async (_tenantId: string, key: string) =>
        key === 'epic' ? epicType : { ...taskType, key }
    )

    const result = await service.update('org_test_1', mockIssueRow.id, {
      parentIssueId: 'iss_other_team_parent',
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/issue-parent-team-mismatch',
      httpStatus: 422,
    })
  })

  it('rejects a parent whose ancestors include the child', async () => {
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) => {
        if (id === mockIssueRow.id) return mockIssueRow
        if (id === 'iss_cycle_parent')
          return {
            ...mockIssueRow,
            id,
            identifier: 'CONSOLE-77',
            typeKey: 'epic',
            parentIssueId: 'iss_cycle_ancestor',
          }
        return {
          ...mockIssueRow,
          id,
          identifier: 'CONSOLE-78',
          typeKey: 'epic',
          parentIssueId: mockIssueRow.id,
        }
      }
    )
    workStructureRepo.retrieveWorkItemTypeByKey.mockImplementation(
      async (_tenantId: string, key: string) =>
        key === 'epic' ? epicType : { ...taskType, key }
    )

    const result = await service.update('org_test_1', mockIssueRow.id, {
      parentIssueId: 'iss_cycle_parent',
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/issue-parent-cycle',
      httpStatus: 422,
    })
  })

  it('creates sub-issues in one transaction with inherited context', async () => {
    const parent = {
      ...mockIssueRow,
      id: 'iss_sub_parent',
      identifier: 'CONSOLE-10',
      title: 'Parent epic',
      typeKey: 'epic',
      teamId: 'team_child',
      priority: 'high',
      cycleId: 'cyc_active',
    }
    const created = new Map<string, typeof mockIssueRow>()
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) => {
        if (id === parent.id) return parent
        return created.get(id) ?? null
      }
    )
    workStructureRepo.retrieveWorkItemTypeByKey.mockImplementation(
      async (_tenantId: string, key: string) =>
        key === 'epic' ? epicType : { ...taskType, key }
    )
    cyclesRepo.retrieveCycle.mockResolvedValue({
      id: 'cyc_active',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
      number: 1,
      name: 'Active cycle',
      startsAt: BigInt(Math.floor(Date.now() / 1000) - 3600),
      endsAt: BigInt(Math.floor(Date.now() / 1000) + 3600),
      completedAt: null,
      deletedAt: null,
      createdAt: 1787760000n,
      updatedAt: 1787760000n,
    })
    repository.listIssueOrderScope.mockResolvedValue([
      { id: 'iss_existing_child', identifier: 'CONSOLE-11', position: 1024 },
    ])
    txMock.createIssue.mockImplementation(
      async (params: { id: string } & Record<string, unknown>) => {
        const row = { ...mockIssueRow, ...params }
        created.set(params.id, row)
        return row
      }
    )

    const result = await service.createSubIssues(
      'org_test_1',
      parent.id,
      { titles: ['First child', 'Second child'] },
      { actor: { type: 'agent', id: 'agent_1' } }
    )

    expect(result.error).toBeNull()
    expect(result.data?.map((issue) => issue.title)).toEqual([
      'First child',
      'Second child',
    ])
    expect(txMock.createIssue).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        title: 'First child',
        teamId: 'team_child',
        projectId: mockProjectRow.id,
        priority: 'high',
        parentIssueId: parent.id,
        cycleId: 'cyc_active',
        typeKey: 'task',
        position: 2048,
        status: 'todo',
      })
    )
    expect(txMock.createIssue).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        title: 'Second child',
        position: 3072,
      })
    )
    expect(txMock.createEvent).toHaveBeenCalledTimes(2)
  })

  it('returns the create error instead of partial sub-issues when allocation fails', async () => {
    const parent = {
      ...mockIssueRow,
      id: 'iss_sub_parent_fail',
      identifier: 'CONSOLE-12',
      typeKey: 'epic',
    }
    repository.retrieve.mockResolvedValue(parent)
    workStructureRepo.retrieveWorkItemTypeByKey.mockImplementation(
      async (_tenantId: string, key: string) =>
        key === 'epic' ? epicType : { ...taskType, key }
    )
    txMock.allocateIssueNumber
      .mockResolvedValueOnce({
        projectId: mockProjectRow.id,
        key: mockProjectRow.key,
        number: 1,
      })
      .mockResolvedValueOnce(null)

    const result = await service.createSubIssues(
      'org_test_1',
      parent.id,
      { titles: ['First child', 'Second child'] },
      { actor: { type: 'agent', id: 'agent_1' } }
    )

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/team-not-in-project',
      httpStatus: 422,
    })
    expect(repository.getBatchEnrichment).not.toHaveBeenCalled()
  })

  it('moves an issue between two adjacent neighbours', async () => {
    const target = {
      ...mockIssueRow,
      id: 'iss_reorder_target',
      identifier: 'CONSOLE-3',
      position: 1024,
      parentIssueId: 'iss_reorder_parent',
    }
    const after = {
      ...target,
      id: 'iss_reorder_after',
      identifier: 'CONSOLE-1',
      position: 512,
    }
    const before = {
      ...target,
      id: 'iss_reorder_before',
      identifier: 'CONSOLE-2',
      position: 2048,
    }
    const rows = new Map([target, after, before].map((row) => [row.id, row]))
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) => rows.get(id) ?? null
    )
    repository.listIssueOrderScope.mockResolvedValue([after, before])

    const result = await service.reorder('org_test_1', target.id, {
      beforeIssueRef: before.id,
      afterIssueRef: after.id,
    })

    expect(result.error).toBeNull()
    expect(result.data?.renumbered).toBe(false)
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      target.id,
      expect.objectContaining({ position: 1280 })
    )
  })

  it('appends an issue after the last neighbour', async () => {
    const target = {
      ...mockIssueRow,
      id: 'iss_reorder_target',
      identifier: 'CONSOLE-3',
    }
    const after = {
      ...target,
      id: 'iss_reorder_after',
      identifier: 'CONSOLE-1',
      position: 2048,
    }
    const rows = new Map([target, after].map((row) => [row.id, row]))
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) => rows.get(id) ?? null
    )
    repository.listIssueOrderScope.mockResolvedValue([after])

    const result = await service.reorder('org_test_1', target.id, {
      afterIssueRef: after.id,
    })

    expect(result.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      target.id,
      expect.objectContaining({ position: 3072 })
    )
  })

  it('inserts an issue before the first neighbour', async () => {
    const target = {
      ...mockIssueRow,
      id: 'iss_reorder_target',
      identifier: 'CONSOLE-3',
    }
    const before = {
      ...target,
      id: 'iss_reorder_before',
      identifier: 'CONSOLE-2',
      position: 2048,
    }
    const rows = new Map([target, before].map((row) => [row.id, row]))
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) => rows.get(id) ?? null
    )
    repository.listIssueOrderScope.mockResolvedValue([before])

    const result = await service.reorder('org_test_1', target.id, {
      beforeIssueRef: before.id,
    })

    expect(result.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      target.id,
      expect.objectContaining({ position: 1024 })
    )
  })

  it('renumbers the scope when the neighbours have no gap left', async () => {
    const target = {
      ...mockIssueRow,
      id: 'iss_reorder_target',
      identifier: 'CONSOLE-3',
    }
    const after = {
      ...target,
      id: 'iss_reorder_after',
      identifier: 'CONSOLE-1',
      position: 1024,
    }
    const before = {
      ...target,
      id: 'iss_reorder_before',
      identifier: 'CONSOLE-2',
      position: 1025,
    }
    const rows = new Map([target, after, before].map((row) => [row.id, row]))
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) => rows.get(id) ?? null
    )
    repository.listIssueOrderScope.mockResolvedValue([after, before])

    const result = await service.reorder('org_test_1', target.id, {
      beforeIssueRef: before.id,
      afterIssueRef: after.id,
    })

    expect(result.error).toBeNull()
    expect(result.data?.renumbered).toBe(true)
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      before.id,
      expect.objectContaining({ position: 3072 })
    )
    expect(txMock.updateIssue).toHaveBeenCalledWith(
      target.id,
      expect.objectContaining({ position: 2048 })
    )
  })

  it('rejects a neighbour from another parent scope', async () => {
    const target = {
      ...mockIssueRow,
      id: 'iss_reorder_target',
      parentIssueId: 'iss_parent_a',
    }
    const other = {
      ...mockIssueRow,
      id: 'iss_reorder_other',
      parentIssueId: 'iss_parent_b',
    }
    const rows = new Map([target, other].map((row) => [row.id, row]))
    repository.retrieve.mockImplementation(
      async (_tenantId: string, id: string) => rows.get(id) ?? null
    )

    const result = await service.reorder('org_test_1', target.id, {
      afterIssueRef: other.id,
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/issue-reorder-invalid',
      httpStatus: 422,
    })
    expect(repository.transaction).not.toHaveBeenCalled()
  })
})

describe('selection-sourced issue creation', () => {
  const source = { ...mockIssueRow, teamId: null, archivedAt: null }
  const input = {
    title: 'Check storage allocation',
    creatorUserId: 'usr_creator_1',
    projectId: mockProjectRow.id,
    selectionSource: {
      issueRef: source.id,
      relationship: 'related' as const,
      draftId: '15e95840-14b0-41d7-91e6-3a23ec128723',
    },
  }
  const context = {
    actor: { type: 'user' as const, id: 'usr_creator_1' },
    selectionAuthorization: { userId: 'usr_creator_1', sourceId: source.id },
  }
  beforeEach(() => {
    repository.retrieve.mockImplementation(
      async (_tenant: string, id: string) => (id === source.id ? source : null)
    )
    issueLinksRepo.createRelation.mockResolvedValue({ id: 'relation-1' })
  })
  it('does not write without owning API authorization or across project boundaries', async () => {
    expect(
      (await service.create(tenant.organizationId, input)).error?.code
    ).toBe('projects/issue-not-found')
    expect(
      (
        await service.create(
          tenant.organizationId,
          { ...input, projectId: null },
          context
        )
      ).error?.code
    ).toBe('projects/issue-not-found')
    expect(txMock.createIssue).not.toHaveBeenCalled()
  })
  it('creates the relation in the same transaction and replays the original issue', async () => {
    txMock.allocateIssueNumber.mockResolvedValue({
      projectId: source.projectId,
      key: 'CONSOLE',
      number: 2,
    })
    const first = await service.create(tenant.organizationId, input, context)
    expect(first.error).toBeNull()
    expect(first.data?.identifier).toBe('CONSOLE-2')
    const write = { ...txMock.createIssue.mock.calls[0]![0], teamId: null }
    expect(write).toMatchObject({ parentIssueId: null })
    expect(issueLinksRepo.createRelation).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'relates-to' }),
      txMock.transactionClient
    )
    repository.retrieve.mockImplementation(
      async (_tenant: string, id: string) =>
        id === source.id
          ? source
          : id === write.id
            ? { ...source, ...write }
            : null
    )
    const replay = await service.create(tenant.organizationId, input, context)
    expect(replay.data?.identifier).toBe('CONSOLE-2')
    expect(txMock.createIssue).toHaveBeenCalledTimes(1)
    expect(issueLinksRepo.createRelation).toHaveBeenCalledTimes(1)
  })
  it('uses the normal hierarchy for a sub-issue rather than duplicating the source link', async () => {
    workStructureRepo.retrieveWorkItemTypeByKey.mockImplementation(
      async (_tenant: string, key: string) =>
        key === subtaskType.key ? subtaskType : taskType
    )
    const result = await service.create(
      tenant.organizationId,
      {
        ...input,
        selectionSource: { ...input.selectionSource, relationship: 'child' },
      },
      context
    )
    expect(result.error).toBeNull()
    expect(txMock.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        parentIssueId: source.id,
        typeKey: subtaskType.key,
      })
    )
    expect(issueLinksRepo.createRelation).not.toHaveBeenCalled()
  })
  it('rejects even an originally correct draft when its source is moved before commit', async () => {
    txMock.retrieveIssueForUpdate.mockResolvedValue({
      ...source,
      projectId: 'prj_other',
    })
    const result = await service.create(tenant.organizationId, input, context)
    expect(result.error?.code).toBe('projects/issue-update-conflict')
    expect(issueLinksRepo.createRelation).not.toHaveBeenCalled()
  })
})

describe('publishing a private Issue draft', () => {
  const id = '0d854357-174c-4e3f-9160-423e2546089a'
  const body = {
    title: 'Finish private draft',
    projectId: mockProjectRow.id,
    creatorUserId: 'usr_creator_1',
    savedDraft: { id, revision: 3 },
  }
  const context = {
    actor: { type: 'user' as const, id: 'usr_creator_1' },
    draftPublisherUserId: 'usr_creator_1',
    draftPublisherCanRead: true,
  }
  beforeEach(() => {
    issueDrafts.findDraft
      .mockReset()
      .mockResolvedValue({ revision: 3, publishedIssueId: null })
    issueDrafts.consumeDraft.mockReset().mockResolvedValue({ count: 1 })
  })
  it('will not access an owner draft for a prompt or unverified actor', async () => {
    const result = await service.create(tenant.organizationId, body)
    expect(result.error?.code).toBe('projects/issue-draft-not-found')
    expect(issueDrafts.findDraft).not.toHaveBeenCalled()
    expect(txMock.createIssue).not.toHaveBeenCalled()
  })
  it('uses tenant and owner plus latest revision and commits draft consumption with Issue creation', async () => {
    const result = await service.create(tenant.organizationId, body, context)
    expect(result.error).toBeNull()
    expect(issueDrafts.consumeDraft).toHaveBeenCalledWith(
      txMock.transactionClient,
      { tenantId: tenant.id, ownerUserId: 'usr_creator_1' },
      id,
      3,
      result.data?.id
    )
  })
  it('returns the original Issue at a same-scope retry without creating a second one', async () => {
    issueDrafts.findDraft.mockResolvedValue({
      revision: 3,
      publishedIssueId: mockIssueRow.id,
    })
    repository.retrieve.mockResolvedValue(mockIssueRow)
    const result = await service.create(tenant.organizationId, body, context)
    expect(result.data?.id).toBe(mockIssueRow.id)
    expect(txMock.createIssue).not.toHaveBeenCalled()
    expect(issueDrafts.consumeDraft).not.toHaveBeenCalled()
  })
  it('returns a conflict before opening an Issue transaction for unsaved newer edits', async () => {
    issueDrafts.findDraft.mockResolvedValue({
      revision: 4,
      publishedIssueId: null,
    })
    const result = await service.create(tenant.organizationId, body, context)
    expect(result.error?.code).toBe('projects/issue-draft-conflict')
    expect(repository.transaction).not.toHaveBeenCalled()
  })
  it('throws inside the Issue transaction if another editor advanced the draft', async () => {
    issueDrafts.consumeDraft.mockResolvedValue({ count: 0 })
    const execute = vi.fn(async (callback: (tx: typeof txMock) => unknown) =>
      callback(txMock)
    )
    repository.transaction.mockImplementation(execute)
    const result = await service.create(tenant.organizationId, body, context)
    expect(result.error?.code).toBe('projects/issue-draft-conflict')
    await expect(execute.mock.results[0]!.value).rejects.toThrow()
  })
})

describe('inactivity closure rechecks the Issue under its write lock', () => {
  const autoClose = { type: 'system' as const, id: 'team-issue-auto-close' }

  it('rolls the status transition back when a policy or protection has changed', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)
    const confirm = vi.fn().mockResolvedValue(false)
    const result = await service.update(
      tenant.organizationId,
      mockIssueRow.id,
      { status: 'done', expectedRevision: mockIssueRow.revision },
      { actor: autoClose, confirmAutomaticClose: confirm }
    )
    expect(result.error?.code).toBe('projects/issue-auto-close-ineligible')
    expect(confirm).toHaveBeenCalledWith(txMock.transactionClient)
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('records the original workflow event with the inactivity reason and worker attribution', async () => {
    repository.retrieve.mockResolvedValue(mockIssueRow)
    const result = await service.update(
      tenant.organizationId,
      mockIssueRow.id,
      { status: 'done', expectedRevision: mockIssueRow.revision },
      { actor: autoClose, confirmAutomaticClose: async () => true }
    )
    expect(result.error).toBeNull()
    expect(txMock.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'status-changed',
        actorType: 'system',
        actorId: 'team-issue-auto-close',
        metadata: { reason: 'team-inactivity' },
      })
    )
  })
})

describe('status changes respect dependency order', () => {
  const predecessor = {
    id: 'issue_before',
    identifier: 'CONSOLE-1',
    title: 'Ship the schema',
    status: 'todo',
    teamId: null,
  }
  const checks = (policy: 'warn' | 'block', type = 'finish-to-start') => ({
    policy,
    edges: [{ type, satisfiedWhen: 'completed', predecessor }],
  })
  const update = (
    dependencyOrder?: 'ask' | 'proceed',
    status = 'in-progress'
  ) =>
    service.update(tenant.organizationId, mockIssueRow.id, {
      status,
      expectedRevision: mockIssueRow.revision,
      ...(dependencyOrder ? { dependencyOrder } : {}),
    })

  beforeEach(() => {
    repository.retrieve.mockResolvedValue(mockIssueRow)
  })

  it('saves the start and returns the open predecessors by type', async () => {
    repository.readDependencyOrderChecks.mockResolvedValue(checks('warn'))
    const result = await update()
    expect(result.error).toBeNull()
    expect(txMock.updateIssue).toHaveBeenCalled()
    expect(result.data?.dependencyWarning).toEqual({
      transition: 'start',
      predecessorsByType: {
        'finish-to-start': [
          {
            id: 'issue_before',
            identifier: 'CONSOLE-1',
            title: 'Ship the schema',
            status: 'todo',
            satisfiedWhen: 'completed',
            waitingFor: 'finish',
          },
        ],
      },
    })
  })

  it('asks for confirmation without saving when the caller wants to confirm first', async () => {
    repository.readDependencyOrderChecks.mockResolvedValue(checks('warn'))
    const result = await update('ask')
    expect(result.error?.code).toBe(
      'projects/issue-dependency-order-unconfirmed'
    )
    expect(result.error?.details?.dependencyWarning).toMatchObject({
      transition: 'start',
    })
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('refuses the change when the organization makes it a hard stop', async () => {
    repository.readDependencyOrderChecks.mockResolvedValue(checks('block'))
    const result = await update('proceed')
    expect(result.error?.code).toBe('projects/issue-dependency-order-blocked')
    expect(txMock.updateIssue).not.toHaveBeenCalled()
  })

  it('lets a start through when only finish-side dependencies are open', async () => {
    repository.readDependencyOrderChecks.mockResolvedValue(
      checks('block', 'finish-to-finish')
    )
    const result = await update('ask')
    expect(result.error).toBeNull()
    expect(result.data?.dependencyWarning).toBeUndefined()
  })

  it('checks finish-side dependencies when the Issue is completed', async () => {
    repository.readDependencyOrderChecks.mockResolvedValue(
      checks('warn', 'finish-to-finish')
    )
    const result = await update(undefined, 'done')
    expect(result.data?.dependencyWarning?.transition).toBe('complete')
    expect(
      Object.keys(result.data?.dependencyWarning?.predecessorsByType ?? {})
    ).toEqual(['finish-to-finish'])
  })
})

describe('In progress sets the holder', () => {
  const inProgressState = {
    ...todoState,
    id: 'wfs_in_progress_1',
    key: 'in-progress',
    name: 'In progress',
    category: 'started',
    isDefault: false,
    position: 1,
  }
  const inReviewState = {
    ...inProgressState,
    id: 'wfs_in_review_1',
    key: 'in-review',
    name: 'In review',
    position: 2,
  }

  function statefulIssue(overrides: Partial<typeof mockIssueRow> = {}) {
    let row = { ...mockIssueRow, ...overrides }
    repository.retrieve.mockImplementation(async () => row)
    txMock.retrieveIssueForUpdate.mockImplementation(async () => row)
    txMock.updateIssue.mockImplementation(
      async (_id: string, params: Partial<typeof mockIssueRow>) => {
        row = {
          ...row,
          ...params,
          revision: (row.revision ?? 0) + 1,
        }
        return row
      }
    )
    txMock.transactionClient.issue.findFirst.mockImplementation(async () => ({
      ...row,
      tenantId: tenant.id,
      creatorActorId: null,
      assigneeUserId: null,
      project: { key: mockProjectRow.key },
    }))
    return () => row
  }

  function liveExecution(overrides: Record<string, unknown> = {}) {
    return {
      tenantId: tenant.id,
      runId: 'run_a',
      parentExecutionId: null,
      harnessKey: 'codex',
      status: 'running',
      finishedAt: null,
      sessionOutcome: null,
      runtimeBinding: { machineId: 'hz-main' },
      ...overrides,
    }
  }

  function heldClaim(overrides: Record<string, unknown> = {}) {
    return {
      id: 'issueClaim_holder_1',
      tenantId: tenant.id,
      projectId: mockProjectRow.id,
      issueId: mockIssueRow.id,
      runId: 'run_holder',
      executionId: 'agex_holder',
      parentExecutionId: null,
      harnessKey: 'codex',
      machineId: 'hz-main',
      accountLabel: null,
      repository: null,
      branch: null,
      scopePaths: [],
      startedAt: 1000n,
      lastHeartbeatAt: 1000n,
      releasedAt: null,
      releaseReason: null,
      execution: {
        id: 'agex_holder',
        harnessKey: 'codex',
        sessionTitle: null,
        lastServerActivityAt: null,
      },
      ...overrides,
    }
  }

  beforeEach(() => {
    workStructureRepo.listWorkflowStates.mockResolvedValue([
      todoState,
      inProgressState,
      inReviewState,
    ])
    txMock.transactionClient.workflowState.findFirst.mockResolvedValue(
      inProgressState
    )
  })

  it('records one hold for the session and saves the rest of the update', async () => {
    const current = statefulIssue()
    txMock.transactionClient.execution.findFirst.mockResolvedValue(
      liveExecution({ runId: 'run_worker' })
    )

    const result = await service.update(
      tenant.organizationId,
      mockIssueRow.id,
      { status: 'in-progress', title: 'Taken by the session' },
      {
        actor: { type: 'agent', id: 'agex_worker' },
        createSource: 'mcp',
        sessionId: 'agex_worker',
      }
    )

    expect(result.error).toBeNull()
    expect(txMock.transactionClient.issueClaim.create).toHaveBeenCalledTimes(1)
    expect(txMock.transactionClient.issueClaim.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          executionId: 'agex_worker',
          runId: 'run_worker',
          harnessKey: 'codex',
          machineId: 'hz-main',
        }),
      })
    )
    expect(current()).toMatchObject({
      status: 'in-progress',
      title: 'Taken by the session',
    })
  })

  it('refuses another Run before writing the status or title', async () => {
    const current = statefulIssue()
    txMock.transactionClient.execution.findFirst.mockResolvedValue(
      liveExecution({ runId: 'run_other' })
    )
    txMock.transactionClient.issueClaim.findMany.mockResolvedValue([
      heldClaim(),
    ])

    const result = await service.update(
      tenant.organizationId,
      mockIssueRow.id,
      { status: 'in-progress', title: 'Should not save' },
      {
        actor: { type: 'agent', id: 'agex_other' },
        createSource: 'mcp',
        sessionId: 'agex_other',
      }
    )

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'ISSUE_CLAIMED',
      message: expect.stringContaining(
        'This Issue is already in progress, held by codex on hz-main (session agex_holder'
      ),
    })
    expect(result.error?.message).toContain(
      'Pick other work, or pass join: true when it is the same delivery, a review or a fix.'
    )
    expect(txMock.transactionClient.issueClaim.create).not.toHaveBeenCalled()
    expect(txMock.updateIssue).not.toHaveBeenCalled()
    expect(current()).toMatchObject({
      status: 'todo',
      title: mockIssueRow.title,
    })
  })

  it("accepts the holder's parent setting the same Issue In progress", async () => {
    const current = statefulIssue()
    const parent = liveExecution({
      runId: 'run_parent',
      parentExecutionId: null,
    })
    const child = liveExecution({
      runId: 'run_child',
      parentExecutionId: 'agex_parent',
    })
    txMock.transactionClient.execution.findFirst.mockImplementation(
      async ({ where }: { where: { id: string } }) =>
        where.id === 'agex_parent' ? parent : child
    )
    txMock.transactionClient.issueClaim.findMany.mockResolvedValue([
      heldClaim({
        runId: 'run_child',
        executionId: 'agex_child',
        parentExecutionId: 'agex_parent',
      }),
    ])

    const result = await service.update(
      tenant.organizationId,
      mockIssueRow.id,
      { status: 'in-progress', title: 'Parent takes the Issue' },
      {
        actor: { type: 'agent', id: 'agex_parent' },
        createSource: 'mcp',
        sessionId: 'agex_parent',
      }
    )

    expect(result.error).toBeNull()
    expect(txMock.transactionClient.issueClaim.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          executionId: 'agex_parent',
          joined: true,
        }),
      })
    )
    expect(current()).toMatchObject({
      status: 'in-progress',
      title: 'Parent takes the Issue',
    })
  })

  it('writes no hold when a person sets the Issue In progress', async () => {
    const current = statefulIssue()

    const result = await service.update(
      tenant.organizationId,
      mockIssueRow.id,
      { status: 'in-progress' },
      { actor: { type: 'user', id: 'usr_person' } }
    )

    expect(result.error).toBeNull()
    expect(txMock.transactionClient.issueClaim.create).not.toHaveBeenCalled()
    expect(
      txMock.transactionClient.issueClaim.updateMany
    ).not.toHaveBeenCalled()
    expect(current().status).toBe('in-progress')
  })

  it.each([
    ['a person', {}],
    [
      'a session',
      {
        actor: { type: 'agent' as const, id: 'agex_worker' },
        createSource: 'mcp' as const,
        sessionId: 'agex_worker',
      },
    ],
  ])(
    'releases every open hold when %s moves the Issue to Done',
    async (_who, context) => {
      statefulIssue({
        status: 'in-progress',
        workflowStateId: inProgressState.id,
      })

      const result = await service.update(
        tenant.organizationId,
        mockIssueRow.id,
        { status: 'done' },
        context
      )

      expect(result.error).toBeNull()
      expect(
        txMock.transactionClient.issueClaim.updateMany
      ).toHaveBeenCalledWith({
        where: {
          tenantId: tenant.id,
          issueId: mockIssueRow.id,
          releasedAt: null,
        },
        data: expect.objectContaining({ releaseReason: 'issue-moved' }),
      })
    }
  )

  it('releases every open hold when a Team transfer moves the Issue out of a started state', async () => {
    const started = {
      ...todoState,
      id: 'wfs_src_started',
      key: 'doing',
      category: 'started',
      isDefault: false,
    }
    const targetTodo = {
      ...todoState,
      id: 'wfs_dst_todo',
      key: 'todo',
      category: 'unstarted',
      isDefault: true,
    }
    workStructureRepo.listWorkflowStates.mockImplementation(
      async (_tenantId: string, teamId?: string) =>
        teamId === 'team_source'
          ? [started]
          : teamId === 'team_destination'
            ? [targetTodo]
            : [todoState]
    )
    txMock.transactionClient.workflowState.findFirst.mockResolvedValue(
      targetTodo
    )
    repository.retrieve.mockResolvedValue({
      ...mockIssueRow,
      status: 'doing',
      workflowStateId: started.id,
      teamId: 'team_source',
    })

    const result = await service.update(
      tenant.organizationId,
      mockIssueRow.id,
      { teamId: 'team_destination' },
      { actor: { type: 'user', id: 'usr_person' } }
    )

    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('todo')
    expect(txMock.transactionClient.issueClaim.updateMany).toHaveBeenCalledWith(
      {
        where: {
          tenantId: tenant.id,
          issueId: mockIssueRow.id,
          releasedAt: null,
        },
        data: expect.objectContaining({ releaseReason: 'issue-moved' }),
      }
    )
  })
})
