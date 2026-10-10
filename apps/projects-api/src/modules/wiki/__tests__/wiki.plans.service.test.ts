import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  wiki: { retrievePage: vi.fn() },
  authorship: { validateExecutionAuthor: vi.fn() },
  repository: {
    listPlans: vi.fn(),
    currentRevisionFormats: vi.fn(),
    planContext: vi.fn(),
    associationTitles: vi.fn(),
    createPlan: vi.fn(),
    updatePlan: vi.fn(),
    planHistory: vi.fn(),
  },
  associations: { readAssociations: vi.fn(), replaceAssociations: vi.fn() },
  issues: { retrieve: vi.fn(), create: vi.fn() },
  workStructure: {
    listMilestones: vi.fn(),
    milestoneDetails: { createMilestone: vi.fn() },
  },
  delivery: { upsertIssuePlan: vi.fn() },
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../wiki.service.js', () => mocks.wiki)
vi.mock('../wiki.plans.repository.js', () => mocks.repository)
vi.mock('../wiki.associations.repository.js', () => mocks.associations)
vi.mock('../../issues/index.js', () => mocks.issues)
vi.mock('../../work-structure/index.js', () => mocks.workStructure)
vi.mock('../../delivery/index.js', () => mocks.delivery)
vi.mock('../../collaboration/index.js', () => mocks.authorship)

const service = await import('../wiki.plans.service.js')

const TENANT = { id: 'ten_1' }
const PROJECT = { id: 'prj_1' }
const CREATED_AT = 1787767200

function createWikiPage(overrides: Record<string, unknown> = {}) {
  return {
    object: 'projects.wiki-page',
    id: 'wpg_1',
    tenantId: TENANT.id,
    projectId: PROJECT.id,
    slug: 'plan-wpg_1',
    title: 'Launch intent',
    body: 'Launch body',
    contentFormat: 'markdown',
    content: null,
    contentSchemaVersion: null,
    currentRevisionId: 'wrv_1',
    parentPageId: null,
    issueId: null,
    implementationRunId: null,
    kind: 'plan',
    implementationPlanStatus: null,
    implementationPlanSourceRef: null,
    implementationPlanSummary: null,
    revisionCount: 2,
    authorUserId: 'usr_1',
    authorExecutionId: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

function setupPlanRetrieve(kind: 'plan' | 'implementation-plan' = 'plan') {
  const page =
    kind === 'plan'
      ? createWikiPage()
      : createWikiPage({
          kind: 'implementation-plan',
          title: 'Canonical plan',
          issueId: 'iss_1',
          implementationPlanStatus: 'active',
          implementationPlanSummary: 'Canonical summary',
        })
  mocks.wiki.retrievePage.mockResolvedValue({ data: page, error: null })
  mocks.repository.planContext.mockResolvedValue({
    metadata:
      kind === 'plan'
        ? { kind: 'exploration', status: 'draft', summary: 'Explore' }
        : null,
    pinnedRuns: [{ id: 'run_1', planRevisionId: 'wrv_9' }],
  })
  mocks.associations.readAssociations.mockResolvedValue(
    kind === 'plan'
      ? [{ targetType: 'issue', targetId: 'iss_1', relation: 'plans' }]
      : [{ targetType: 'issue', targetId: 'iss_1', relation: 'plans' }]
  )
  mocks.repository.associationTitles.mockResolvedValue(
    new Map([['iss_1', 'Issue one']])
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue(TENANT)
  mocks.projects.resolveProject.mockResolvedValue(PROJECT)
  mocks.authorship.validateExecutionAuthor.mockResolvedValue(null)
  mocks.associations.replaceAssociations.mockResolvedValue(null)
  mocks.workStructure.listMilestones.mockResolvedValue({
    data: [],
    error: null,
  })
})

describe('Wiki Plans service validation', () => {
  it('lists scoped summaries without bodies but with currentRevision and webUrl', async () => {
    mocks.repository.listPlans.mockResolvedValue([
      {
        id: 'wpg_1',
        projectId: PROJECT.id,
        title: 'Launch intent',
        kind: 'plan',
        implementationPlanStatus: null,
        implementationPlanSummary: null,
        updatedAt: CREATED_AT,
        currentRevisionId: 'wrv_3',
        planMetadata: {
          kind: 'exploration',
          status: 'draft',
          summary: 'Explore',
        },
        _count: { revisions: 3 },
      },
    ])
    mocks.repository.currentRevisionFormats.mockResolvedValue(
      new Map([['wrv_3', 'richdoc']])
    )
    const result = await service.list('org_1', 'prj_1', { limit: 1 })
    expect(result.error).toBeNull()
    expect(mocks.tenants.resolveTenant).toHaveBeenCalledWith('org_1')
    expect(mocks.projects.resolveProject).toHaveBeenCalledWith(
      TENANT.id,
      'prj_1'
    )
    expect(mocks.repository.listPlans).toHaveBeenCalledWith(
      TENANT.id,
      PROJECT.id,
      { limit: 1 }
    )
    expect(result.data?.items).toHaveLength(1)
    const item = result.data?.items[0]
    expect(item).toMatchObject({
      object: 'projects.plan',
      id: 'wpg_1',
      projectId: PROJECT.id,
      kind: 'exploration',
      status: 'draft',
      currentRevision: 3,
    })
    expect(item?.webUrl).toContain('/projects/prj_1/plans/wpg_1')
    expect(item).toMatchObject({ format: 'richdoc' })
    expect(mocks.repository.currentRevisionFormats).toHaveBeenCalledWith(
      TENANT.id,
      ['wrv_3']
    )
    expect(item).not.toHaveProperty('body')
    expect(item).not.toHaveProperty('page')
    expect(item).not.toHaveProperty('associations')
  })

  it('rejects canonical implementation plan updates without touching persistence', async () => {
    setupPlanRetrieve('implementation-plan')
    const result = await service.update('org_1', 'prj_1', 'wpg_1', {
      title: 'Try to edit canonical',
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(result.error?.description).toContain('implementation_plan_upsert')
    expect(mocks.repository.updatePlan).not.toHaveBeenCalled()
    const retrieved = await service.retrieve('org_1', 'prj_1', 'wpg_1')
    expect(retrieved.data?.pinnedRuns).toEqual([
      { id: 'run_1', planRevisionId: 'wrv_9' },
    ])
  })

  it('surfaces invalid association targets as client errors', async () => {
    setupPlanRetrieve('plan')
    mocks.associations.replaceAssociations.mockResolvedValue(
      'Every association target must exist in this tenant and Project.'
    )
    const result = await service.linksUpdate('org_1', 'prj_1', 'wpg_1', [
      { targetType: 'issue', targetId: 'iss_missing', relation: 'plans' },
    ])
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(result.error?.description).toContain('Every association target')
  })

  it('preserves explicit Software Entity rejection without a catalog owner', async () => {
    setupPlanRetrieve('plan')
    mocks.associations.replaceAssociations.mockResolvedValue(
      'Software Entity associations require the Software Catalog ownership resolver.'
    )
    const result = await service.linksUpdate('org_1', 'prj_1', 'wpg_1', [
      {
        targetType: 'software-entity',
        targetId: 'swe_1',
        relation: 'implements',
      },
    ])
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(result.error?.description).toContain('Software Catalog')
  })

  it('validates revision author execution before writing', async () => {
    setupPlanRetrieve('plan')
    mocks.authorship.validateExecutionAuthor.mockResolvedValue({
      code: 'projects/agent-execution-not-found',
      message: 'The agent execution could not be found.',
      httpStatus: 404,
    })
    const updated = await service.update('org_1', 'prj_1', 'wpg_1', {
      title: 'Updated',
      authorExecutionId: 'agex_missing',
    })
    expect(updated.data).toBeNull()
    expect(updated.error).toMatchObject({
      code: 'projects/agent-execution-not-found',
    })
    expect(mocks.repository.updatePlan).not.toHaveBeenCalled()
    const linked = await service.linksUpdate(
      'org_1',
      'prj_1',
      'wpg_1',
      [{ targetType: 'phase', targetId: 'ms_1', relation: 'plans' }],
      undefined,
      'agex_missing'
    )
    expect(linked.error).toMatchObject({
      code: 'projects/agent-execution-not-found',
    })
    expect(mocks.associations.replaceAssociations).not.toHaveBeenCalled()
  })

  it('rejects plan updates without the concurrency token', async () => {
    setupPlanRetrieve('plan')
    const result = await service.update('org_1', 'prj_1', 'wpg_1', {
      title: 'Updated',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/wiki-revision-conflict')
    expect(result.error?.details).toEqual({
      expectedRevisionId: null,
      currentRevisionId: 'wrv_1',
    })
    expect(mocks.repository.updatePlan).not.toHaveBeenCalled()
  })

  it('maps a stale plan token to the conflict error', async () => {
    setupPlanRetrieve('plan')
    mocks.repository.updatePlan.mockResolvedValue({
      status: 'conflict',
      currentRevisionId: 'wrv_9',
    })
    const result = await service.update('org_1', 'prj_1', 'wpg_1', {
      title: 'Updated',
      expectedRevisionId: 'wrv_1',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/wiki-revision-conflict')
    expect(result.error?.details).toEqual({
      expectedRevisionId: 'wrv_1',
      currentRevisionId: 'wrv_9',
    })
  })

  it('inherits the latest snapshot on metadata-only plan updates', async () => {
    setupPlanRetrieve('plan')
    mocks.wiki.retrievePage.mockResolvedValue({
      data: createWikiPage({
        body: 'Rich projection',
        contentFormat: 'richdoc',
        content: { schema: '876.richdoc', version: 1, blocks: [] },
        contentSchemaVersion: 1,
      }),
      error: null,
    })
    mocks.repository.updatePlan.mockResolvedValue({ status: 'ok' })
    const result = await service.update('org_1', 'prj_1', 'wpg_1', {
      status: 'active',
      expectedRevisionId: 'wrv_1',
    })
    expect(result.error).toBeNull()
    expect(mocks.repository.updatePlan).toHaveBeenCalledWith(
      TENANT.id,
      PROJECT.id,
      'wpg_1',
      expect.objectContaining({
        body: 'Rich projection',
        contentFormat: 'richdoc',
        contentJson: { schema: '876.richdoc', version: 1, blocks: [] },
        contentSchemaVersion: 1,
      }),
      expect.anything(),
      'wrv_1'
    )
  })

  it('explains partial Plan to Issues completion and guides retry without duplication', async () => {
    setupPlanRetrieve('plan')
    mocks.associations.readAssociations.mockResolvedValue([])
    mocks.repository.associationTitles.mockResolvedValue(new Map())
    mocks.issues.create
      .mockResolvedValueOnce({ data: { id: 'iss_10' }, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Invalid issue.',
          httpStatus: 400,
          description: 'Title is reserved.',
        },
      })
    const result = await service.createWork(
      'org_1',
      'prj_1',
      'wpg_1',
      {
        action: 'create-issues',
        items: [{ title: 'First work' }, { title: 'Second work' }],
      },
      'usr_1'
    )
    expect(result.data).toBeNull()
    expect(mocks.issues.create).toHaveBeenCalledTimes(2)
    expect(mocks.associations.replaceAssociations).toHaveBeenCalledTimes(1)
    expect(mocks.associations.replaceAssociations.mock.calls[0]?.[1]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          targetType: 'issue',
          targetId: 'iss_10',
          relation: 'plans',
        }),
      ])
    )
    expect(result.error?.description).toContain('1 of 2')
    expect(result.error?.description).toContain('iss_10')
    expect(result.error?.description).toContain('Second work')
    expect(result.error?.description?.toLowerCase()).toContain('duplication')
  })

  it('inherits one linked Phase and carries the selected type and priority to created work', async () => {
    setupPlanRetrieve('plan')
    mocks.associations.readAssociations.mockResolvedValue([
      { targetType: 'phase', targetId: 'ms_1', relation: 'plans' },
    ])
    mocks.repository.associationTitles.mockResolvedValue(new Map())
    mocks.workStructure.listMilestones.mockResolvedValue({
      data: [{ id: 'ms_1' }],
      error: null,
    })
    mocks.issues.create.mockResolvedValue({
      data: { id: 'iss_new' },
      error: null,
    })

    await service.createWork(
      'org_1',
      'prj_1',
      'wpg_1',
      {
        action: 'create-issues',
        items: [
          { title: 'Feature child', typeKey: 'feature', priority: 'high' },
        ],
      },
      'usr_1'
    )

    expect(mocks.issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        typeKey: 'feature',
        priority: 'high',
        milestoneId: 'ms_1',
        parentIssueId: null,
      })
    )
  })

  it('requires an explicit choice when a Plan links multiple Phases', async () => {
    setupPlanRetrieve('plan')
    mocks.associations.readAssociations.mockResolvedValue([
      { targetType: 'phase', targetId: 'ms_1', relation: 'plans' },
      { targetType: 'phase', targetId: 'ms_2', relation: 'plans' },
    ])
    mocks.repository.associationTitles.mockResolvedValue(new Map())

    const result = await service.createWork(
      'org_1',
      'prj_1',
      'wpg_1',
      { action: 'create-issues', items: [{ title: 'One' }] },
      'usr_1'
    )

    expect(result.error?.description).toContain(
      'Choose one linked Project Phase'
    )
    expect(mocks.issues.create).not.toHaveBeenCalled()
  })

  it('allows intentional No Phase and applies the selected parent Issue', async () => {
    setupPlanRetrieve('plan')
    mocks.issues.retrieve.mockResolvedValue({
      data: { id: 'iss_parent', projectId: PROJECT.id },
      error: null,
    })
    mocks.issues.create.mockResolvedValue({
      data: { id: 'iss_child' },
      error: null,
    })

    await service.createWork(
      'org_1',
      'prj_1',
      'wpg_1',
      {
        action: 'create-issues',
        phaseId: null,
        parentIssueId: 'iss_parent',
        items: [{ title: 'Child' }],
      },
      'usr_1'
    )

    expect(mocks.issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        milestoneId: null,
        parentIssueId: 'iss_parent',
      })
    )
  })

  it('rejects a parent Issue from another Project', async () => {
    setupPlanRetrieve('plan')
    mocks.issues.retrieve.mockResolvedValue({
      data: { id: 'iss_foreign', projectId: 'prj_other' },
      error: null,
    })

    const result = await service.createWork(
      'org_1',
      'prj_1',
      'wpg_1',
      {
        action: 'create-issues',
        parentIssueId: 'iss_foreign',
        items: [{ title: 'Child' }],
      },
      'usr_1'
    )

    expect(result.error?.description).toContain('parent Issue must belong')
    expect(mocks.issues.create).not.toHaveBeenCalled()
  })

  it('preserves supplied Phase outcome fields when creating a Phase from a Plan', async () => {
    setupPlanRetrieve('plan')
    mocks.workStructure.milestoneDetails.createMilestone.mockResolvedValue({
      data: { id: 'ms_new' },
      error: null,
    })

    await service.createWork(
      'org_1',
      'prj_1',
      'wpg_1',
      {
        action: 'create-phase',
        key: 'planning-v2',
        name: 'Planning V2',
        description: 'Deliver the next planning outcome.',
        startDate: 1788000000,
        targetDate: 1789000000,
        ownerUserId: 'usr_owner',
      },
      'usr_1'
    )

    expect(
      mocks.workStructure.milestoneDetails.createMilestone
    ).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        description: 'Deliver the next planning outcome.',
        startDate: 1788000000,
        targetDate: 1789000000,
        ownerUserId: 'usr_owner',
      })
    )
  })
})
