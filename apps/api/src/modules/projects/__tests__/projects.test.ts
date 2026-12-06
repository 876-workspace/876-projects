import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  classifyProjectIdentity,
  PROJECT_LOGO_MAX_BYTES,
} from '@876/projects/project-identity'

const logoStorage = vi.hoisted(() => ({
  uploadProjectLogo: vi.fn(),
  retireProjectLogo: vi.fn(),
}))
vi.mock('../../record-attachments/index.js', () => logoStorage)

const identityKinds = vi.hoisted(() => vi.fn())
vi.mock('../../software/index.js', () => ({
  projectIdentityKinds: identityKinds,
}))

const {
  layoutsRepo,
  projectCustomFieldsRepo,
  tenantsRepo,
  repository,
  workStructureRepo,
  goalDetailsRepo,
  goalListRepo,
  taskListsRepo,
  cyclesRepo,
  typeAccess,
  issuesRepo,
  issueLinksRepo,
  labelsRepo,
  commentsRepo,
  ganttRepo,
  baselinesRepo,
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
  tenantsRepo: {
    retrieveByOrganization: vi.fn(),
  },
  repository: {
    list: vi.fn(),
    count: vi.fn(),
    retrieve: vi.fn(),
    retrieveByKey: vi.fn(),
    teamKeyExists: vi.fn().mockResolvedValue(false),
    retrieveBySlug: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    applyUpdate: vi.fn(),
    addMember: vi.fn(),
    archive: vi.fn(),
    hardDelete: vi.fn(),
    listMembers: vi.fn(),
    retrieveMember: vi.fn(),
    createMember: vi.fn(),
    removeMember: vi.fn(),
  },
  workStructureRepo: { seedPreset: vi.fn() },
  // Goal detail/list repositories connect to the DB
  // pool at module-eval time via `work-structure.routes.ts`. Mock them here
  // too, or importing `projects.service.js` throws
  // `PROJECTS_DATABASE_URL is not configured` before a single test runs.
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
  typeAccess: { resolveOwnedWorkItemType: vi.fn() },
  issuesRepo: {
    buildWhereClause: vi.fn(),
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
  labelsRepo: {
    list: vi.fn(),
    retrieve: vi.fn(),
    retrieveByName: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    hardDelete: vi.fn(),
  },
  commentsRepo: {
    list: vi.fn(),
    count: vi.fn(),
    retrieve: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    hardDelete: vi.fn(),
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

vi.mock('../../labels/entity-labels.service.js', () => ({
  deleteEntityLabels: vi.fn(),
  listEntityLabels: vi.fn(),
  setEntityLabels: vi.fn(),
}))
vi.mock('../../tenants/tenants.repository.js', () => tenantsRepo)
vi.mock('../projects.repository.js', () => repository)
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
vi.mock('../../work-structure/work-item-type-access.js', () => typeAccess)
vi.mock('../../issues/issues.repository.js', () => issuesRepo)
vi.mock('../../issues/issue-links.repository.js', () => issueLinksRepo)
vi.mock('../../labels/labels.repository.js', () => labelsRepo)
vi.mock('../../comments/comments.repository.js', () => commentsRepo)

vi.mock('../gantt.repository.js', () => ganttRepo)
vi.mock('../baselines.repository.js', () => baselinesRepo)
vi.mock('../../layouts/layouts.repository.js', () => layoutsRepo)
vi.mock(
  '../../custom-fields/project-custom-fields.repository.js',
  () => projectCustomFieldsRepo
)
vi.mock('../../coordination/index.js', () => ({
  removeSubjectRows: vi.fn(),
  getSubjectCadenceStatesMany: vi.fn(async () => new Map()),
}))
const coordination = await import('../../coordination/index.js')
const service = await import('../projects.service.js')
const schemas = await import('../projects.schemas.js')

const tenant = {
  id: 'prjten_test_1',
  organizationId: 'org_test_1',
  triageProjectId: 'prj_triage_1',
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

const workItemType = {
  id: 'wit_task_1',
  tenantId: tenant.id,
  key: 'task',
  name: 'Task',
  iconKey: 'circle-check',
  color: '#3b82f6',
  hierarchyLevel: 1,
  description: null,
  isDefault: true,
  position: 0,
  archivedAt: null,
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
  visibility: 'organization',
  status: 'planned',
  health: 'on-track',
  startDate: 1787767200n,
  targetDate: 1788767200n,
  nextIssueNumber: 1,
  customerId: null,
  defaultWorkItemTypeId: workItemType.id,
  position: 0,
  archivedAt: null,
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
  _count: { members: 0 },
}

const mockMemberRow = {
  id: 'prjmem_1',
  projectId: 'prj_alpha_1',
  userId: 'usr_member_1',
  role: 'member',
  createdAt: 1787767200n,
}

beforeEach(() => {
  identityKinds.mockResolvedValue(new Map())
  layoutsRepo.listLayouts.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFields.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValues.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValuesForProjects.mockResolvedValue(
    []
  )
  vi.clearAllMocks()
  delete process.env.DELETION_MODE
  tenantsRepo.retrieveByOrganization.mockResolvedValue(tenant)
  typeAccess.resolveOwnedWorkItemType.mockResolvedValue(workItemType)
})

describe('project schemas', () => {
  it('accepts a project-level default work item type on create and update', () => {
    expect(
      schemas.createProjectBodySchema.parse({
        name: 'Console',
        defaultWorkItemTypeId: 'wit_task_1',
        leadTeamId: 'team_platform',
      })
    ).toMatchObject({
      defaultWorkItemTypeId: 'wit_task_1',
      leadTeamId: 'team_platform',
    })

    expect(
      schemas.updateProjectBodySchema.parse({ defaultWorkItemTypeId: null })
    ).toEqual({ defaultWorkItemTypeId: null })
  })

  it('still rejects empty project updates', () => {
    expect(schemas.updateProjectBodySchema.safeParse({}).success).toBe(false)
  })
})

describe('projects service', () => {
  describe('project logo updates', () => {
    const org = tenant.organizationId
    const projectId = mockProjectRow.id
    const owner = {
      kind: 'person' as const,
      userId: mockProjectRow.leadUserId,
      executionId: null,
      delegatedProjectId: null,
    }
    const png = {
      contentType: 'image/png' as const,
      base64:
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=',
    }
    const oldIdentity = {
      projectType: 'application',
      iconKey: 'layers',
      imageFileId: 'file_old',
    }
    const row = { ...mockProjectRow, revision: 3, manualIdentity: oldIdentity }

    beforeEach(() => {
      repository.retrieve.mockResolvedValue(row)
      logoStorage.uploadProjectLogo.mockResolvedValue('file_new')
    })

    it('uploads a file before switching references and retiring the former logo', async () => {
      repository.applyUpdate.mockResolvedValueOnce({
        kind: 'updated',
        row: {
          ...row,
          manualIdentity: { ...oldIdentity, imageFileId: 'file_new' },
        },
        retiredLogoFileId: 'file_old',
      })
      const result = await service.update(
        org,
        projectId,
        { logo: png },
        undefined,
        owner
      )
      expect(result.data?.identity?.icon).toMatchObject({
        kind: 'image',
        alt: row.name,
        url: `/api/projects/${projectId}/logo/file_new`,
        fallback: { kind: 'icon', key: 'layers' },
      })
      expect(logoStorage.uploadProjectLogo).toHaveBeenCalledWith(
        { organizationId: org, projectId, actorUserId: owner.userId },
        Buffer.from(png.base64, 'base64'),
        'image/png',
        'logo.png'
      )
      expect(repository.applyUpdate).toHaveBeenCalledWith(
        tenant.id,
        projectId,
        expect.objectContaining({
          expectedRevision: 3,
          logoFileId: 'file_new',
        })
      )
      expect(logoStorage.uploadProjectLogo).toHaveBeenCalledBefore(
        repository.applyUpdate
      )
      expect(logoStorage.retireProjectLogo).toHaveBeenCalledWith(
        expect.anything(),
        'file_old'
      )
      expect(repository.applyUpdate).toHaveBeenCalledBefore(
        logoStorage.retireProjectLogo
      )
    })

    it('denies logo changes by a project editor without owner or admin authority', async () => {
      const result = await service.update(
        org,
        projectId,
        { logo: png },
        undefined,
        {
          ...owner,
          userId: 'usr_editor',
          memberType: 'member',
        }
      )
      expect(result.error?.code).toBe('projects/forbidden')
      expect(logoStorage.uploadProjectLogo).not.toHaveBeenCalled()
      expect(repository.applyUpdate).not.toHaveBeenCalled()
    })

    it('rejects unsupported MIME types, oversized files and mismatched bytes', async () => {
      const parse = (logo: unknown) =>
        schemas.updateProjectWithLogoBodySchema.safeParse({ logo })
      expect(parse({ ...png, contentType: 'image/jpeg' }).success).toBe(false)
      const oversized = {
        ...png,
        base64: Buffer.alloc(PROJECT_LOGO_MAX_BYTES + 1).toString('base64'),
      }
      const malformed = { ...png, base64: 'bm90IGFuIGltYWdl' }
      for (const logo of [oversized, malformed]) {
        expect(
          (await service.update(org, projectId, { logo }, undefined, owner))
            .error?.code
        ).toBe('projects/invalid-project-logo')
      }
      expect(logoStorage.uploadProjectLogo).not.toHaveBeenCalled()
    })

    it('clears the image and keeps the selected icon', async () => {
      repository.applyUpdate.mockResolvedValueOnce({
        kind: 'updated',
        row: {
          ...row,
          manualIdentity: { projectType: 'application', iconKey: 'layers' },
        },
        retiredLogoFileId: 'file_old',
      })
      const result = await service.update(
        org,
        projectId,
        { logo: null },
        undefined,
        {
          ...owner,
          userId: 'usr_admin',
          isAdmin: true,
          memberType: 'member',
        }
      )
      expect(result.data?.identity?.icon).toEqual({
        kind: 'icon',
        key: 'layers',
      })
      expect(repository.applyUpdate).toHaveBeenCalledWith(
        tenant.id,
        projectId,
        expect.objectContaining({ logoFileId: null })
      )
      expect(logoStorage.retireProjectLogo).toHaveBeenCalledWith(
        expect.anything(),
        'file_old'
      )
      expect(logoStorage.uploadProjectLogo).not.toHaveBeenCalled()
    })

    it('retires the staged file on a concurrent project update', async () => {
      repository.applyUpdate.mockResolvedValueOnce({
        kind: 'revision-conflict',
        currentRevision: 4,
      })
      const result = await service.update(
        org,
        projectId,
        { logo: png },
        undefined,
        owner
      )
      expect(result.error?.code).toBe('projects/project-revision-conflict')
      expect(logoStorage.retireProjectLogo).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        'file_new'
      )
    })
  })

  it('backfills in bounded batches, skips manual identities, and makes a second pass a no-op', async () => {
    const observation = {
      rootPath: '',
      observedRevision: 'abc',
      manifests: [
        {
          path: 'package.json',
          dependencies: ['next'],
          language: 'TypeScript',
        },
      ],
      entityKinds: [],
    }
    let automatic = {
      ...mockProjectRow,
      id: 'prj_auto',
      identityObservation: observation,
      detectedIdentity: null as unknown,
    }
    const manual = {
      ...mockProjectRow,
      id: 'prj_manual',
      manualIdentity: { projectType: 'library', iconKey: 'package' },
    }
    repository.list.mockImplementation(async () => [manual, automatic])
    repository.update.mockImplementation(async (_tenant, _id, data) => {
      automatic = { ...automatic, ...data }
      return automatic
    })
    const first = await service.backfillIdentities('org_test_1', {
      apply: true,
      limit: 100,
    })
    expect(first.data).toEqual({
      object: 'project-identity-backfill',
      updated: 1,
      wouldUpdate: 1,
      unchanged: 0,
      skipped: 1,
      nextCursor: null,
    })
    expect(identityKinds).toHaveBeenCalledWith(tenant.id, ['prj_auto'])
    expect(repository.update).toHaveBeenCalledTimes(1)
    expect(repository.update.mock.calls[0]![2]).not.toHaveProperty(
      'manualIdentity'
    )
    repository.update.mockClear()
    expect(
      (await service.backfillIdentities('org_test_1', { apply: true })).data
    ).toMatchObject({ updated: 0, wouldUpdate: 0, unchanged: 1, skipped: 1 })
    expect(repository.update).not.toHaveBeenCalled()
  })
  it('refreshes identical detected metadata without changing project timestamps', async () => {
    const identityObservation = {
      rootPath: '',
      observedRevision: 'abc',
      entityKinds: [],
      manifests: [
        {
          path: 'package.json',
          dependencies: ['next'],
          language: 'TypeScript',
        },
      ],
    }
    const detectedIdentity = classifyProjectIdentity(identityObservation, 100)
    repository.retrieve.mockResolvedValue({
      ...mockProjectRow,
      identityObservation,
      detectedIdentity,
    })
    const result = await service.update('org_test_1', mockProjectRow.id, {
      refreshIdentity: true,
    })
    expect(result.error).toBeNull()
    expect(result.data?.identity).toEqual(detectedIdentity)
    expect(repository.update).not.toHaveBeenCalled()
  })
  it('derives and uniquifies keys when no explicit key is supplied', async () => {
    repository.retrieveByKey
      .mockResolvedValueOnce(mockProjectRow)
      .mockResolvedValueOnce(null)
    repository.retrieveBySlug.mockResolvedValue(null)
    repository.create.mockImplementation(async (params) => ({
      ...mockProjectRow,
      name: params.name,
      key: params.key,
      defaultWorkItemTypeId: params.defaultWorkItemTypeId ?? null,
    }))

    const result = await service.create('org_test_1', {
      name: 'Mobile Core Engine',
    })

    expect(result.error).toBeNull()
    expect(result.data?.key).toBe('MOBILE2')
    expect(repository.retrieveByKey).toHaveBeenNthCalledWith(
      1,
      tenant.id,
      'MOBILE'
    )
    expect(repository.retrieveByKey).toHaveBeenNthCalledWith(
      2,
      tenant.id,
      'MOBILE2'
    )
  })

  it('persists and serializes a tenant-owned project default work item type', async () => {
    repository.retrieveByKey.mockResolvedValue(null)
    repository.retrieveBySlug.mockResolvedValue(null)
    repository.create.mockResolvedValue(mockProjectRow)

    const result = await service.create('org_test_1', {
      name: 'Console Platform',
      key: 'CONSOLE',
      defaultWorkItemTypeId: workItemType.id,
    })

    expect(typeAccess.resolveOwnedWorkItemType).toHaveBeenCalledWith(
      tenant.id,
      workItemType.id
    )
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: tenant.id,
        defaultWorkItemTypeId: workItemType.id,
      })
    )
    expect(result.data?.defaultWorkItemTypeId).toBe(workItemType.id)
  })

  it('creates a Project with its lead Team in the same repository operation', async () => {
    repository.retrieveByKey.mockResolvedValue(null)
    repository.retrieveBySlug.mockResolvedValue(null)
    repository.create.mockResolvedValue(mockProjectRow)

    const result = await service.create('org_test_1', {
      name: 'Platform Refresh',
      key: 'PLAT',
      leadTeamId: 'team_platform',
    })

    expect(result.error).toBeNull()
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: tenant.id,
        leadTeamId: 'team_platform',
      })
    )
  })

  it('rejects a missing or inactive lead Team without leaving a Project', async () => {
    repository.retrieveByKey.mockResolvedValue(null)
    repository.retrieveBySlug.mockResolvedValue(null)
    repository.create.mockResolvedValue(null)

    const result = await service.create('org_test_1', {
      name: 'Platform Refresh',
      key: 'PLAT',
      leadTeamId: 'team_missing',
    })

    expect(result.error?.code).toBe('projects/team-not-found')
    expect(result.data).toBeNull()
  })

  it('rejects a project default work item type outside the tenant', async () => {
    typeAccess.resolveOwnedWorkItemType.mockResolvedValueOnce(null)

    const result = await service.create('org_test_1', {
      name: 'Console Platform',
      defaultWorkItemTypeId: 'wit_other_tenant',
    })

    expect(result.error?.code).toBe('projects/work-item-type-not-found')
    expect(repository.create).not.toHaveBeenCalled()
  })

  it('allows clearing the project default work item type', async () => {
    repository.retrieve.mockResolvedValue(mockProjectRow)
    repository.applyUpdate.mockResolvedValue({
      kind: 'updated',
      row: { ...mockProjectRow, defaultWorkItemTypeId: null },
    })

    const result = await service.update('org_test_1', mockProjectRow.id, {
      defaultWorkItemTypeId: null,
    })

    expect(typeAccess.resolveOwnedWorkItemType).not.toHaveBeenCalled()
    expect(repository.applyUpdate).toHaveBeenCalledWith(
      tenant.id,
      mockProjectRow.id,
      expect.objectContaining({
        data: expect.objectContaining({ defaultWorkItemTypeId: null }),
      })
    )
    expect(result.data?.defaultWorkItemTypeId).toBeNull()
  })

  it('maps a stale expectedRevision to a 409 conflict carrying both revisions', async () => {
    repository.retrieve.mockResolvedValue(mockProjectRow)
    repository.applyUpdate.mockResolvedValue({
      kind: 'revision-conflict',
      currentRevision: 4,
    })

    const result = await service.update('org_test_1', mockProjectRow.id, {
      name: 'Renamed',
      expectedRevision: 2,
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/project-revision-conflict',
      httpStatus: 409,
      details: { expectedRevision: 2, currentRevision: 4 },
    })
    expect(repository.applyUpdate).toHaveBeenCalledWith(
      tenant.id,
      mockProjectRow.id,
      expect.objectContaining({ expectedRevision: 2 })
    )
  })

  it('creates Projects with no-signal health and day precision by default', async () => {
    repository.retrieveByKey.mockResolvedValue(null)
    repository.retrieveBySlug.mockResolvedValue(null)
    repository.create.mockResolvedValue(mockProjectRow)

    await service.create('org_test_1', { name: 'Console Platform' })

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        health: 'no-signal',
        priority: 'none',
        startDatePrecision: 'day',
        targetDatePrecision: 'day',
      })
    )
  })

  it('validates a non-null project default before updating', async () => {
    repository.retrieve.mockResolvedValue(mockProjectRow)
    typeAccess.resolveOwnedWorkItemType.mockResolvedValueOnce(null)

    const result = await service.update('org_test_1', mockProjectRow.id, {
      defaultWorkItemTypeId: 'wit_missing',
    })

    expect(result.error?.code).toBe('projects/work-item-type-not-found')
    expect(repository.applyUpdate).not.toHaveBeenCalled()
  })

  it('rejects invalid and colliding explicit project keys', async () => {
    const invalid = await service.create('org_test_1', {
      name: 'Bad key',
      key: 'x',
    })
    expect(invalid.error?.code).toBe('projects/invalid-project-key')

    repository.retrieveByKey.mockResolvedValueOnce(mockProjectRow)
    const collision = await service.create('org_test_1', {
      name: 'Another Console',
      key: 'CONSOLE',
    })
    expect(collision.error?.code).toBe('projects/project-key-taken')
  })

  it('lists projects within the resolved tenant and serializes defaults', async () => {
    repository.list.mockResolvedValue([mockProjectRow])
    repository.count.mockResolvedValue(1)

    const result = await service.list('org_test_1', { limit: 25 })

    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ limit: 25 })
    )
    expect(result.data?.items[0]?.defaultWorkItemTypeId).toBe(workItemType.id)
    expect(result.data?.totalCount).toBe(1)
  })

  it('resolves projects by opaque id or uppercase key', async () => {
    repository.retrieve.mockResolvedValueOnce(mockProjectRow)
    expect(await service.resolveProject(tenant.id, mockProjectRow.id)).toEqual(
      mockProjectRow
    )

    repository.retrieveByKey.mockResolvedValueOnce(mockProjectRow)
    expect(await service.resolveProject(tenant.id, 'console')).toEqual(
      mockProjectRow
    )
    expect(repository.retrieveByKey).toHaveBeenCalledWith(tenant.id, 'CONSOLE')
  })

  it('soft archives by default and hard deletes in hard mode', async () => {
    repository.retrieve.mockResolvedValue(mockProjectRow)
    repository.archive.mockResolvedValue(mockProjectRow)

    const soft = await service.remove('org_test_1', mockProjectRow.id)
    expect(soft.data?.deleted).toBe(true)
    expect(repository.archive).toHaveBeenCalledWith(
      tenant.id,
      mockProjectRow.id,
      expect.any(BigInt),
      { type: 'system', id: null }
    )

    vi.clearAllMocks()
    tenantsRepo.retrieveByOrganization.mockResolvedValue(tenant)
    repository.retrieve.mockResolvedValue(mockProjectRow)
    process.env.DELETION_MODE = 'hard'
    const hard = await service.remove('org_test_1', mockProjectRow.id)
    expect(hard.data?.deleted).toBe(true)
    expect(repository.hardDelete).toHaveBeenCalledWith(
      tenant.id,
      mockProjectRow.id
    )
    expect(coordination.removeSubjectRows).toHaveBeenCalledWith(
      tenant.id,
      'project',
      mockProjectRow.id
    )
  })

  it('lists, creates, and removes members only after resolving the project', async () => {
    repository.retrieve.mockResolvedValue(mockProjectRow)
    repository.listMembers.mockResolvedValue([mockMemberRow])
    repository.retrieveMember.mockResolvedValueOnce(null)
    repository.addMember.mockResolvedValue(mockMemberRow)

    const list = await service.listMembers('org_test_1', mockProjectRow.id)
    expect(list.data?.[0]?.userId).toBe('usr_member_1')

    const add = await service.addMember('org_test_1', mockProjectRow.id, {
      userId: 'usr_member_1',
    })
    expect(add.data?.role).toBe('member')

    repository.retrieveMember.mockResolvedValueOnce(mockMemberRow)
    const remove = await service.removeMember(
      'org_test_1',
      mockProjectRow.id,
      'usr_member_1'
    )
    expect(remove.data?.deleted).toBe(true)
    expect(repository.removeMember).toHaveBeenCalledWith(
      tenant.id,
      mockProjectRow.id,
      'usr_member_1',
      { type: 'system', id: null }
    )
  })

  it('returns tenant-not-found without touching project storage', async () => {
    tenantsRepo.retrieveByOrganization.mockResolvedValueOnce(null)

    const result = await service.retrieve('org_missing', mockProjectRow.id)
    expect(result.error?.code).toBe('projects/tenant-not-found')
    expect(repository.retrieve).not.toHaveBeenCalled()
  })

  it('retrieves projects by opaque id or project key through the real service (Blocker 3)', async () => {
    // Repository retrieve matches strictly by id; retrieveByKey matches strictly by uppercase key.
    repository.retrieve.mockImplementation(async (_tenantId: string, id: string) =>
      id === mockProjectRow.id ? mockProjectRow : null
    )
    repository.retrieveByKey.mockImplementation(
      async (_tenantId: string, key: string) =>
        key === mockProjectRow.key ? mockProjectRow : null
    )

    const byId = await service.retrieve('org_test_1', mockProjectRow.id)
    expect(byId.error).toBeNull()
    expect(byId.data?.id).toBe(mockProjectRow.id)

    const byUpperKey = await service.retrieve('org_test_1', 'CONSOLE')
    expect(byUpperKey.error).toBeNull()
    expect(byUpperKey.data?.id).toBe(mockProjectRow.id)

    const byLowerKey = await service.retrieve('org_test_1', 'console')
    expect(byLowerKey.error).toBeNull()
    expect(byLowerKey.data?.id).toBe(mockProjectRow.id)

    const missing = await service.retrieve('org_test_1', 'UNKNOWN')
    expect(missing.data).toBeNull()
    expect(missing.error?.code).toBe('projects/project-not-found')
  })

  it('persists, updates, and filters project visibility in API schemas and service', async () => {
    expect(
      schemas.createProjectBodySchema.parse({
        name: 'Secret',
        visibility: 'private',
      }).visibility
    ).toBe('private')
    expect(
      schemas.updateProjectBodySchema.parse({ visibility: 'organization' })
        .visibility
    ).toBe('organization')
    expect(
      schemas.listProjectsQuerySchema.parse({ visibility: 'private' }).visibility
    ).toBe('private')
    expect(
      schemas.createProjectBodySchema.safeParse({
        name: 'Bad',
        visibility: 'public',
      }).success
    ).toBe(false)

    repository.retrieveByKey.mockResolvedValue(null)
    repository.retrieveBySlug.mockResolvedValue(null)
    repository.create.mockResolvedValue({
      ...mockProjectRow,
      visibility: 'private',
    })
    const created = await service.create('org_test_1', {
      name: 'Secret',
      visibility: 'private',
    })
    expect(created.error).toBeNull()
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ visibility: 'private' })
    )
    expect(created.data?.visibility).toBe('private')

    repository.retrieve.mockResolvedValue({
      ...mockProjectRow,
      visibility: 'private',
    })
    repository.applyUpdate.mockResolvedValue({
      kind: 'updated',
      row: { ...mockProjectRow, visibility: 'organization' },
    })
    const updated = await service.update('org_test_1', mockProjectRow.id, {
      visibility: 'organization',
    })
    expect(updated.error).toBeNull()
    expect(repository.applyUpdate).toHaveBeenCalledWith(
      tenant.id,
      mockProjectRow.id,
      expect.objectContaining({
        data: expect.objectContaining({ visibility: 'organization' }),
      })
    )
    expect(updated.data?.visibility).toBe('organization')

    repository.list.mockResolvedValue([mockProjectRow])
    repository.count.mockResolvedValue(1)
    await service.list('org_test_1', { visibility: 'organization' })
    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ visibility: 'organization' })
    )
  })

  it('forwards memberUserId and matching actor membershipId to project list and count', async () => {
    expect(
      schemas.listProjectsQuerySchema.parse({ memberUserId: 'usr_member_1' })
    ).toEqual({ memberUserId: 'usr_member_1' })

    repository.list.mockResolvedValue([mockProjectRow])
    repository.count.mockResolvedValue(1)

    await service.list('org_test_1', {
      limit: 100,
      memberUserId: 'usr_member_1',
    })
    expect(repository.list).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ limit: 100, memberUserId: 'usr_member_1' })
    )
    expect(repository.list.mock.calls.at(-1)?.[1]).not.toHaveProperty(
      'memberMembershipId'
    )
    expect(repository.count).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ memberUserId: 'usr_member_1' })
    )

    const matchingActor = {
      kind: 'person' as const,
      userId: 'usr_member_1',
      membershipId: 'mem_member_1',
      executionId: null,
      delegatedProjectId: null,
      isAdmin: true,
      memberType: 'member' as const,
    }
    await service.list(
      'org_test_1',
      { limit: 100, memberUserId: 'usr_member_1' },
      matchingActor
    )
    expect(repository.list).toHaveBeenLastCalledWith(
      tenant.id,
      expect.objectContaining({
        limit: 100,
        memberUserId: 'usr_member_1',
        memberMembershipId: 'mem_member_1',
      })
    )
    expect(repository.count).toHaveBeenLastCalledWith(
      tenant.id,
      expect.objectContaining({
        memberUserId: 'usr_member_1',
        memberMembershipId: 'mem_member_1',
      })
    )

    await service.list(
      'org_test_1',
      { limit: 100, memberUserId: 'usr_other' },
      matchingActor
    )
    expect(repository.list.mock.calls.at(-1)?.[1]).toMatchObject({
      memberUserId: 'usr_other',
    })
    expect(repository.list.mock.calls.at(-1)?.[1]).not.toHaveProperty(
      'memberMembershipId'
    )
  })
})
