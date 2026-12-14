import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setProvidersForTest } from '../../../providers/index.js'

const {
  applyProfileMock,
  layoutsRepo,
  projectCustomFieldsRepo,
  repository,
  workStructureRepo,
  goalDetailsRepo,
  goalListRepo,
  taskListsRepo,
  cyclesRepo,
  projectsRepo,
  labelsRepo,
  commentsRepo,
  issuesRepo,
  issueLinksRepo,
  ganttRepo,
  baselinesRepo,
} = vi.hoisted(() => ({
  applyProfileMock: vi.fn().mockResolvedValue({ applied: [], skipped: [] }),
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
    retrieveByOrganization: vi.fn(),
    retrieveById: vi.fn(),
    ensureAccountRefSalt: vi.fn(),
    createTenant: vi.fn(),
    ensureTriageProject: vi.fn(),
    createWithTriageProject: vi.fn(),
  },
  // `tenants.service.ts` calls `work-structure.service.ts`'s `seedPreset` to
  // backfill a tenant with no work-structure rows on `ensure()`. That file also imports the
  // projects and issues modules for unrelated resources, and every one of
  // those repositories connects to the DB pool at module-eval time — so each
  // must be mocked here too, or importing `tenants.service.js` throws
  // `PROJECTS_DATABASE_URL is not configured` before a single test runs.
  workStructureRepo: { seedPreset: vi.fn() },
  // Goal detail/list repositories connect to the DB
  // pool at module-eval time via `work-structure.routes.ts`. Mock them here
  // too for the same reason.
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
  projectsRepo: { retrieve: vi.fn(), retrieveByKey: vi.fn() },
  labelsRepo: { retrieve: vi.fn(), retrieveByName: vi.fn(), create: vi.fn() },
  commentsRepo: {
    list: vi.fn(),
    count: vi.fn(),
    retrieve: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    hardDelete: vi.fn(),
  },
  issuesRepo: {
    list: vi.fn(),
    count: vi.fn(),
    retrieve: vi.fn(),
    retrieveByIdentifier: vi.fn(),
    retrieveByRef: vi.fn(),
    listEvents: vi.fn(),
    softDelete: vi.fn(),
    hardDelete: vi.fn(),
    getBatchEnrichment: vi.fn(),
    transaction: vi.fn(),
  },
  issueLinksRepo: {
    listRelations: vi.fn(),
    findRelation: vi.fn(),
    findRelationBetween: vi.fn(),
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
}))

vi.mock('../tenants.repository.js', () => repository)
vi.mock(
  '../../work-structure/work-structure.repository.js',
  () => workStructureRepo
)
vi.mock(
  '../../work-structure/goal-details.repository.js',
  () => goalDetailsRepo
)
vi.mock('../../work-structure/goal-list.repository.js', () => goalListRepo)
vi.mock('../../work-structure/task-lists.repository.js', () => taskListsRepo)
vi.mock('../../work-structure/cycles.repository.js', () => cyclesRepo)
vi.mock('../../projects/projects.repository.js', () => projectsRepo)
vi.mock('../../labels/labels.repository.js', () => labelsRepo)
vi.mock('../../comments/comments.repository.js', () => commentsRepo)
vi.mock('../../issues/issues.repository.js', () => issuesRepo)
vi.mock('../../issues/issue-links.repository.js', () => issueLinksRepo)

vi.mock('../../projects/gantt.repository.js', () => ganttRepo)
vi.mock('../../projects/baselines.repository.js', () => baselinesRepo)
vi.mock('../../layouts/layouts.repository.js', () => layoutsRepo)
vi.mock(
  '../../custom-fields/project-custom-fields.repository.js',
  () => projectCustomFieldsRepo
)
vi.mock('../../preferences/preferences.service.js', () => ({
  applyProfile: applyProfileMock,
}))
const service = await import('../tenants.service.js')
const { serializeTenant } = await import('../tenants.serializers.js')
const { createTenantsRouter } = await import('../tenants.routes.js')

const existingTenantRow = {
  id: 'prjten_existing_1',
  organizationId: 'org_1',
  triageProjectId: 'prj_triage_1',
  createdAt: 1787767200n,
  updatedAt: 1787823000n,
}

const createdTenantRow = {
  id: 'prjten_created_1',
  organizationId: 'org_new',
  triageProjectId: 'prj_triage_new',
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

async function requestJson(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
) {
  const app = express()
  app.use(express.json())
  app.use('/v1/tenants', createTenantsRouter())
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
  setProvidersForTest()
  repository.ensureTriageProject.mockResolvedValue(existingTenantRow)
  layoutsRepo.listLayouts.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFields.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValues.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValuesForProjects.mockResolvedValue(
    []
  )
  vi.clearAllMocks()
})

describe('tenants module', () => {
  it('ensure creates a tenant and a Triage project when none exists', async () => {
    repository.retrieveByOrganization.mockResolvedValue(null)
    repository.createWithTriageProject.mockResolvedValue(createdTenantRow)

    const result = await service.ensure('org_new', { onboarding: true })

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.tenant',
      id: createdTenantRow.id,
      organizationId: 'org_new',
      triageProjectId: createdTenantRow.triageProjectId,
      createdAt: 1787767200,
      updatedAt: 1787767200,
    })
    expect(applyProfileMock).toHaveBeenCalledWith('org_new', 'standard')
    expect(repository.retrieveByOrganization).toHaveBeenCalledWith('org_new')
    expect(repository.createWithTriageProject).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org_new',
        triageProjectKey: 'TRI',
        triageProjectSlug: 'triage',
        tenantId: expect.stringMatching(/^prjten_/),
        triageProjectId: expect.stringMatching(/^prj_/),
        now: expect.any(BigInt),
      })
    )
  })

  it('a bare ensure creates only the mandatory tenant row with no onboarding content', async () => {
    repository.retrieveByOrganization.mockResolvedValue(null)
    repository.createTenant.mockImplementation(
      async (params: {
        tenantId: string
        organizationId: string
        now: bigint
      }) => ({
        id: params.tenantId,
        organizationId: params.organizationId,
        triageProjectId: null,
        createdAt: params.now,
        updatedAt: params.now,
      })
    )

    const result = await service.ensure('org_bare')

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      organizationId: 'org_bare',
      triageProjectId: null,
    })
    expect(repository.createTenant).toHaveBeenCalledWith({
      tenantId: expect.stringMatching(/^prjten_/),
      organizationId: 'org_bare',
      now: expect.any(BigInt),
    })
    expect(repository.createWithTriageProject).not.toHaveBeenCalled()
    expect(workStructureRepo.seedPreset).not.toHaveBeenCalled()
  })

  it('calls applyProfile with the provider profile and provider error does not fail creation', async () => {
    repository.retrieveByOrganization.mockResolvedValue(null)
    repository.createTenant.mockResolvedValue(createdTenantRow)

    setProvidersForTest({
      preferencePolicy: {
        profileFor: vi.fn().mockResolvedValue('detailed-engineering'),
        locks: vi.fn().mockResolvedValue([]),
      },
    })

    const result = await service.ensure('org_with_profile')
    expect(result.error).toBeNull()
    expect(result.isNew).toBe(true)
    expect(applyProfileMock).toHaveBeenCalledWith(
      'org_with_profile',
      'detailed-engineering'
    )

    setProvidersForTest({
      preferencePolicy: {
        profileFor: vi
          .fn()
          .mockRejectedValue(new Error('provider unavailable')),
        locks: vi.fn().mockResolvedValue([]),
      },
    })

    const resultErr = await service.ensure('org_provider_err')
    expect(resultErr.error).toBeNull()
    expect(resultErr.isNew).toBe(true)
  })

  it('uses the explicit profile on creation without reapplying it to an existing tenant', async () => {
    repository.retrieveByOrganization.mockResolvedValueOnce(null)
    repository.createWithTriageProject.mockResolvedValueOnce(createdTenantRow)
    const profileFor = vi.fn().mockResolvedValue('detailed-engineering')
    setProvidersForTest({ preferencePolicy: { profileFor, locks: vi.fn().mockResolvedValue([]) } })

    const created = await service.ensure('org_new', {
      onboarding: true, preferenceProfile: 'minimal-reporting',
    })
    expect(created.isNew).toBe(true)
    expect(profileFor).not.toHaveBeenCalled()
    expect(applyProfileMock).toHaveBeenCalledWith('org_new', 'minimal-reporting')

    applyProfileMock.mockClear()
    repository.retrieveByOrganization.mockResolvedValueOnce(existingTenantRow)
    await service.ensure('org_1', { onboarding: true, preferenceProfile: 'detailed-engineering' })
    expect(applyProfileMock).not.toHaveBeenCalled()
  })

  it('ensure is idempotent — an existing tenant is returned unchanged and nothing is created', async () => {
    repository.retrieveByOrganization.mockResolvedValue(existingTenantRow)

    const result = await service.ensure('org_1')

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.tenant',
      id: existingTenantRow.id,
      organizationId: 'org_1',
      triageProjectId: 'prj_triage_1',
      createdAt: 1787767200,
      updatedAt: 1787823000,
    })
    expect(repository.retrieveByOrganization).toHaveBeenCalledWith('org_1')
    expect(repository.createWithTriageProject).not.toHaveBeenCalled()
    expect(repository.createTenant).not.toHaveBeenCalled()
  })

  it('ensure backfills the work-structure preset only when onboarding is requested', async () => {
    repository.retrieveByOrganization.mockResolvedValue(existingTenantRow)

    await service.ensure('org_1')
    expect(workStructureRepo.seedPreset).not.toHaveBeenCalled()

    await service.ensure('org_1', { onboarding: true })

    expect(workStructureRepo.seedPreset).toHaveBeenCalledTimes(1)
    expect(workStructureRepo.seedPreset).toHaveBeenCalledWith(
      existingTenantRow.id,
      expect.objectContaining({ key: 'software-development' })
    )
    expect(repository.ensureTriageProject).toHaveBeenCalledExactlyOnceWith(
      existingTenantRow.id,
      expect.any(BigInt)
    )
  })

  it('onboards a previously empty tenant and returns its new Triage identity', async () => {
    repository.retrieveByOrganization.mockResolvedValue({
      ...existingTenantRow,
      triageProjectId: null,
    })
    repository.ensureTriageProject.mockResolvedValue(existingTenantRow)
    const result = await service.ensure('org_1', { onboarding: true })
    expect(result.data?.triageProjectId).toBe(existingTenantRow.triageProjectId)
    expect(repository.createTenant).not.toHaveBeenCalled()
    expect(repository.createWithTriageProject).not.toHaveBeenCalled()
  })

  it("ensure sets triageProjectId to the created Triage project's id", async () => {
    repository.retrieveByOrganization.mockResolvedValue(null)
    let assignedTriageId = ''
    repository.createWithTriageProject.mockImplementation(
      async (params: {
        triageProjectId: string
        tenantId: string
        organizationId: string
        now: bigint
      }) => {
        assignedTriageId = params.triageProjectId
        return {
          id: params.tenantId,
          organizationId: params.organizationId,
          triageProjectId: params.triageProjectId,
          createdAt: params.now,
          updatedAt: params.now,
        }
      }
    )

    const result = await service.ensure('org_custom_triage', {
      onboarding: true,
    })

    expect(result.error).toBeNull()
    expect(result.data?.triageProjectId).toBe(assignedTriageId)
    expect(assignedTriageId).toMatch(/^prj_/)
    expect(repository.createWithTriageProject).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org_custom_triage',
        triageProjectId: assignedTriageId,
      })
    )
  })

  it('retrieve returns the serialized tenant with the exact full shape', async () => {
    repository.retrieveByOrganization.mockResolvedValue(existingTenantRow)

    const result = await service.retrieveByOrganization('org_1')

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.tenant',
      id: 'prjten_existing_1',
      organizationId: 'org_1',
      triageProjectId: 'prj_triage_1',
      createdAt: 1787767200,
      updatedAt: 1787823000,
    })
    expect(repository.retrieveByOrganization).toHaveBeenCalledWith('org_1')
  })

  it('retrieve returns projects/tenant-not-found (asserting the complete error object) when absent', async () => {
    repository.retrieveByOrganization.mockResolvedValue(null)

    const result = await service.retrieveByOrganization('org_unknown')

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/tenant-not-found',
      message: 'This organization does not have a 876 Projects workspace.',
      httpStatus: 404,
    })
    expect(repository.retrieveByOrganization).toHaveBeenCalledWith(
      'org_unknown'
    )
  })

  it('the serializer converts every BigInt timestamp to number', () => {
    const rawRow = {
      id: 'prjten_test_timestamps',
      organizationId: 'org_ts',
      triageProjectId: 'prj_triage_ts',
      createdAt: 1787767200n,
      updatedAt: 1787823000n,
    }

    const serialized = serializeTenant(rawRow)

    expect(typeof serialized.createdAt).toBe('number')
    expect(typeof serialized.updatedAt).toBe('number')
    expect(serialized.createdAt).toBe(1787767200)
    expect(serialized.updatedAt).toBe(1787823000)
    expect(serialized).toEqual({
      object: 'projects.tenant',
      id: 'prjten_test_timestamps',
      organizationId: 'org_ts',
      triageProjectId: 'prj_triage_ts',
      createdAt: 1787767200,
      updatedAt: 1787823000,
    })
  })

  it('ensure handles concurrent race condition gracefully when tenant already created', async () => {
    repository.retrieveByOrganization
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingTenantRow)
    repository.createWithTriageProject.mockRejectedValue({ code: 'P2002' })

    const result = await service.ensure('org_1', { onboarding: true })

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.tenant',
      id: existingTenantRow.id,
      organizationId: 'org_1',
      triageProjectId: 'prj_triage_1',
      createdAt: 1787767200,
      updatedAt: 1787823000,
    })
  })

  it('POST /v1/tenants/ensure returns 201 for new tenant and 200 for existing tenant', async () => {
    repository.retrieveByOrganization.mockResolvedValueOnce(null)
    repository.createWithTriageProject.mockResolvedValueOnce(createdTenantRow)

    const responseCreate = await requestJson('POST', '/v1/tenants/ensure', {
      organizationId: 'org_new',
      onboarding: true,
    })
    expect(responseCreate.status).toBe(201)
    expect(responseCreate.body).toEqual({
      data: {
        object: 'projects.tenant',
        id: createdTenantRow.id,
        organizationId: 'org_new',
        triageProjectId: createdTenantRow.triageProjectId,
        createdAt: 1787767200,
        updatedAt: 1787767200,
      },
      error: null,
    })

    repository.retrieveByOrganization.mockResolvedValueOnce(existingTenantRow)
    const responseExisting = await requestJson('POST', '/v1/tenants/ensure', {
      organizationId: 'org_1',
    })
    expect(responseExisting.status).toBe(200)
    expect(responseExisting.body).toEqual({
      data: {
        object: 'projects.tenant',
        id: existingTenantRow.id,
        organizationId: 'org_1',
        triageProjectId: 'prj_triage_1',
        createdAt: 1787767200,
        updatedAt: 1787823000,
      },
      error: null,
    })
  })

  it('GET /v1/tenants/:organizationId returns 404 with complete error shape when absent', async () => {
    repository.retrieveByOrganization.mockResolvedValue(null)

    const response = await requestJson('GET', '/v1/tenants/org_missing')
    expect(response.status).toBe(404)
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'projects/tenant-not-found',
        message: 'This organization does not have a 876 Projects workspace.',
      },
    })
  })

  it('rejects unauthorized requests with projects/unauthorized when internal key is invalid', async () => {
    const response = await requestJson('GET', '/v1/tenants/org_1', undefined, {
      'x-876-service-token': 'wrong-key',
    })
    expect(response.status).toBe(401)
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'projects/unauthorized',
        message: 'This request is missing valid credentials.',
      },
    })
    expect(repository.retrieveByOrganization).not.toHaveBeenCalled()
  })

  it('ensureAccountRefSalt issues a cryptographic salt and persists atomically', async () => {
    const { ensureAccountRefSalt } = await import('../tenants.service.js')
    repository.ensureAccountRefSalt.mockImplementationOnce(
      async (_tenantId: string, candidate: string) => candidate
    )
    const salt = await ensureAccountRefSalt('prjten_1')
    expect(salt.length).toBeGreaterThanOrEqual(32)
    expect(repository.ensureAccountRefSalt).toHaveBeenCalledWith(
      'prjten_1',
      salt,
      expect.any(BigInt)
    )
  })
})
