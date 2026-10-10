import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  tenantsMod,
  projectsMod,
  collaborationMocks,
  repository,
  deliveryMod,
  issuesMod,
} = vi.hoisted(() => ({
  deliveryMod: { retrieveExecution: vi.fn(), retrieveRun: vi.fn() },
  issuesMod: { retrieve: vi.fn() },
  tenantsMod: { resolveTenant: vi.fn() },
  projectsMod: { resolveProject: vi.fn() },
  collaborationMocks: {
    ensureFollows: vi.fn(),
    notifyMentionedUsers: vi.fn(),
  },
  repository: {
    wikiWriter: vi.fn(),
    retrievePageBySlug: vi.fn(),
    retrievePageById: vi.fn(),
    createPage: vi.fn(),
    createRevision: vi.fn(),
    latestRevision: vi.fn(),
    countRevisions: vi.fn(),
    updatePage: vi.fn(),
    updatePageContent: vi.fn(),
    listAllPageLinks: vi.fn(),
    listRevisions: vi.fn(),
    retrieveRevision: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => tenantsMod)
vi.mock('../../projects/index.js', () => projectsMod)
vi.mock('../../collaboration/index.js', async () => {
  const mentions = await import('../../collaboration/mentions.js')
  const { validateExecutionAuthor } =
    await import('../../collaboration/execution-authorship.js')
  return {
    validateExecutionAuthor,
    mentionedUserIds: (body: string, authorUserId?: string | null) =>
      mentions.parseMentionedUserIds(body, {
        selfUserId: authorUserId ?? null,
      }),
    ensureFollows: collaborationMocks.ensureFollows,
    notifyMentionedUsers: collaborationMocks.notifyMentionedUsers,
  }
})
vi.mock('../wiki.repository.js', () => repository)
vi.mock('../../delivery/index.js', () => deliveryMod)
vi.mock('../../issues/index.js', () => issuesMod)

const service = await import('../wiki.service.js')
const slugUtils = await import('../wiki.slug.js')

const tenant = { id: 'ten_alpha' }
const project = { id: 'prj_alpha' }
const CREATED_AT = 1787767200n

function pageRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'wpg_1',
    tenantId: tenant.id,
    projectId: project.id,
    slug: 'launch-plan',
    title: 'Launch Plan',
    parentPageId: null,
    currentRevisionId: 'wrv_1',
    deletedAt: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  }
}

const revisionRow = {
  id: 'wrv_1',
  tenantId: tenant.id,
  pageId: 'wpg_1',
  title: 'Launch Plan',
  body: 'Version one',
  contentFormat: 'markdown',
  contentJson: null,
  contentSchemaVersion: null,
  authorUserId: 'usr_author',
  createdAt: CREATED_AT,
}

beforeEach(() => {
  vi.clearAllMocks()
  tenantsMod.resolveTenant.mockResolvedValue(tenant)
  projectsMod.resolveProject.mockResolvedValue(project)
  repository.wikiWriter.mockReturnValue({})
  repository.latestRevision.mockResolvedValue(revisionRow)
  repository.countRevisions.mockResolvedValue(1)
})

describe('wiki service', () => {
  it('derives the slug from the title and saves the first revision', async () => {
    repository.retrievePageBySlug.mockResolvedValue(null)
    repository.createPage.mockResolvedValue(pageRow())
    repository.createRevision.mockResolvedValue(revisionRow)

    const result = await service.createPage('org_1', project.id, {
      title: 'Launch Plan',
      body: 'Version one',
      authorUserId: 'usr_author',
    })

    expect(result.error).toBeNull()
    expect(result.data?.slug).toBe('launch-plan')
    expect(repository.createPage).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'launch-plan' })
    )
    expect(repository.createRevision).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Launch Plan', body: 'Version one' })
    )
  })

  it('rejects slug collisions within the project', async () => {
    repository.retrievePageBySlug.mockResolvedValue(pageRow())

    const result = await service.createPage('org_1', project.id, {
      title: 'Different Title',
      slug: 'launch-plan',
      body: 'Body',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/wiki-page-slug-taken')
    expect(repository.createPage).not.toHaveBeenCalled()
  })

  it('rejects re-parenting that would create a cycle', async () => {
    repository.retrievePageById.mockImplementation(
      async (_tenantId: string, _projectId: string, id: string) =>
        id === 'wpg_parent' ? pageRow({ id: 'wpg_parent' }) : null
    )
    repository.listAllPageLinks.mockResolvedValue([
      { id: 'wpg_1', parentPageId: null },
      { id: 'wpg_parent', parentPageId: 'wpg_1' },
    ])

    const result = await service.updatePage('org_1', project.id, 'wpg_1', {
      parentPageId: 'wpg_parent',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/wiki-invalid-parent')
    expect(repository.updatePage).not.toHaveBeenCalled()
  })

  it('appends a revision on content change but not on moves alone', async () => {
    repository.retrievePageById.mockResolvedValue(pageRow())
    repository.updatePageContent.mockImplementation(
      async (params: unknown) => ({
        status: 'ok',
        page: pageRow(),
        revision:
          (params as { revision: unknown }).revision === null
            ? null
            : revisionRow,
      })
    )

    await service.updatePage('org_1', project.id, 'wpg_1', {
      body: 'Version two',
      authorUserId: 'usr_author',
      expectedRevisionId: 'wrv_1',
    })
    expect(repository.updatePageContent).toHaveBeenCalledTimes(1)
    expect(repository.updatePageContent).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedRevisionId: 'wrv_1',
        revision: expect.objectContaining({ body: 'Version two' }),
      })
    )

    repository.updatePageContent.mockClear()
    await service.updatePage('org_1', project.id, 'wpg_1', {
      parentPageId: null,
      expectedRevisionId: 'wrv_1',
    })
    expect(repository.updatePageContent).toHaveBeenCalledWith(
      expect.objectContaining({ revision: null })
    )
  })

  it('keeps revisions append-only across successive saves', async () => {
    repository.retrievePageBySlug.mockResolvedValue(null)
    repository.createPage.mockResolvedValue(pageRow())
    repository.retrievePageById.mockResolvedValue(pageRow())
    repository.updatePageContent.mockResolvedValue({
      status: 'ok',
      page: pageRow(),
      revision: revisionRow,
    })

    await service.createPage('org_1', project.id, {
      title: 'Launch Plan',
      body: 'Version one',
    })
    await service.updatePage('org_1', project.id, 'wpg_1', {
      body: 'Version two',
      expectedRevisionId: 'wrv_1',
    })
    await service.updatePage('org_1', project.id, 'wpg_1', {
      body: 'Version three',
      expectedRevisionId: 'wrv_2',
    })

    expect(repository.createRevision).toHaveBeenCalledTimes(1)
    expect(repository.updatePageContent).toHaveBeenCalledTimes(2)
    expect(
      repository.updatePageContent.mock.calls.map(
        (call) => (call[0] as { revision: { body: string } }).revision.body
      )
    ).toEqual(['Version two', 'Version three'])
  })

  it('rejects updates without the concurrency token', async () => {
    repository.retrievePageById.mockResolvedValue(pageRow())

    const result = await service.updatePage('org_1', project.id, 'wpg_1', {
      body: 'Version two',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/wiki-revision-conflict')
    expect(result.error?.description).toContain('wrv_1')
    expect(repository.updatePageContent).not.toHaveBeenCalled()
  })

  it('maps a stale token to the conflict error with the current revision', async () => {
    repository.retrievePageById.mockResolvedValue(pageRow())
    repository.updatePageContent.mockResolvedValue({
      status: 'conflict',
      currentRevisionId: 'wrv_9',
    })

    const result = await service.updatePage('org_1', project.id, 'wpg_1', {
      body: 'Version two',
      expectedRevisionId: 'wrv_1',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/wiki-revision-conflict')
    expect(result.error?.description).toContain('wrv_9')
  })

  it('restores by appending a new revision that copies the old one', async () => {
    const oldRevision = { ...revisionRow, id: 'wrv_old', body: 'Original text' }
    repository.retrievePageById.mockResolvedValue(pageRow())
    repository.retrieveRevision.mockResolvedValue(oldRevision)
    repository.updatePageContent.mockResolvedValue({
      status: 'ok',
      page: pageRow(),
      revision: oldRevision,
    })

    const result = await service.restoreRevision(
      'org_1',
      project.id,
      'wpg_1',
      'wrv_old',
      'usr_author',
      undefined,
      'wrv_1'
    )

    expect(result.error).toBeNull()
    expect(repository.updatePageContent).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedRevisionId: 'wrv_1',
        revision: expect.objectContaining({
          title: oldRevision.title,
          body: 'Original text',
          contentFormat: 'markdown',
          authorUserId: 'usr_author',
        }),
      })
    )
  })

  it('rejects restores without the concurrency token', async () => {
    repository.retrievePageById.mockResolvedValue(pageRow())
    repository.retrieveRevision.mockResolvedValue(revisionRow)

    const result = await service.restoreRevision(
      'org_1',
      project.id,
      'wpg_1',
      'wrv_1',
      'usr_author'
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/wiki-revision-conflict')
    expect(repository.updatePageContent).not.toHaveBeenCalled()
  })

  it('returns 404 when restoring from a missing revision', async () => {
    repository.retrievePageById.mockResolvedValue(pageRow())
    repository.retrieveRevision.mockResolvedValue(null)

    const result = await service.restoreRevision(
      'org_1',
      project.id,
      'wpg_1',
      'wrv_missing'
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/wiki-revision-not-found')
    expect(repository.createRevision).not.toHaveBeenCalled()
  })

  it('detects parent cycles purely from page links', () => {
    expect(
      slugUtils.wouldCreateCycle(
        [
          { id: 'a', parentPageId: null },
          { id: 'b', parentPageId: 'a' },
        ],
        'a',
        'b'
      )
    ).toBe(true)
    expect(
      slugUtils.wouldCreateCycle(
        [
          { id: 'a', parentPageId: null },
          { id: 'b', parentPageId: 'a' },
        ],
        'b',
        'a'
      )
    ).toBe(false)
    expect(slugUtils.wouldCreateCycle([], 'a', 'a')).toBe(true)
  })
})

describe('Wiki execution revision authorship', () => {
  it('keeps pinned plan authorship from its historical revision', async () => {
    repository.retrievePageById.mockResolvedValue(pageRow())
    repository.latestRevision.mockResolvedValue({
      ...revisionRow,
      authorExecutionId: 'latest-author',
      authorUserId: null,
    })
    repository.retrieveRevision.mockResolvedValue({
      ...revisionRow,
      authorExecutionId: 'original-author',
      authorUserId: null,
    })
    const result = await service.retrievePlanSnapshot(
      'org_1',
      project.id,
      'wpg_1',
      'wrv_1'
    )
    expect(result.data?.page.authorExecutionId).toBe('original-author')
    expect(result.data?.page.authorUserId).toBeNull()
  })
  beforeEach(() => {
    repository.retrievePageBySlug.mockResolvedValue(null)
    repository.createPage.mockResolvedValue(pageRow())
    repository.createRevision.mockResolvedValue({
      ...revisionRow,
      authorUserId: null,
      authorExecutionId: 'execution',
    })
    deliveryMod.retrieveExecution.mockResolvedValue({
      data: { id: 'execution', runId: 'run' },
      error: null,
    })
    deliveryMod.retrieveRun.mockResolvedValue({
      data: { projectId: project.id },
      error: null,
    })
  })
  it('persists the author execution on a new canonical revision', async () => {
    const result = await service.createPage('org_1', project.id, {
      title: 'Plan',
      body: 'Plan content',
      implementationRunId: 'run',
      authorExecutionId: 'execution',
    })
    expect(result.error).toBeNull()
    expect(deliveryMod.retrieveExecution).toHaveBeenCalledWith(
      'org_1',
      'execution'
    )
    expect(repository.createRevision).toHaveBeenCalledWith(
      expect.objectContaining({
        authorUserId: null,
        authorExecutionId: 'execution',
      })
    )
  })
  it('rejects an execution from another run before creating the page', async () => {
    deliveryMod.retrieveExecution.mockResolvedValue({
      data: { id: 'execution', runId: 'other-run' },
      error: null,
    })
    const result = await service.createPage('org_1', project.id, {
      title: 'Plan',
      body: 'Plan content',
      implementationRunId: 'run',
      authorExecutionId: 'execution',
    })
    expect(result.error?.code).toBe('projects/agent-execution-not-found')
    expect(repository.createPage).not.toHaveBeenCalled()
  })
  it('rejects an execution unavailable in this tenant', async () => {
    deliveryMod.retrieveExecution.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/agent-execution-not-found',
        message: 'Not found',
        httpStatus: 404,
      },
    })
    const result = await service.createPage('org_1', project.id, {
      title: 'Plan',
      body: 'Plan content',
      authorExecutionId: 'execution',
    })
    expect(result.error?.code).toBe('projects/agent-execution-not-found')
    expect(repository.createPage).not.toHaveBeenCalled()
  })
  it('rejects an execution from another project on an unbound document', async () => {
    deliveryMod.retrieveRun.mockResolvedValue({
      data: { projectId: 'other-project' },
      error: null,
    })
    const result = await service.createPage('org_1', project.id, {
      title: 'Plan',
      body: 'Plan content',
      authorExecutionId: 'execution',
    })
    expect(result.error?.code).toBe('projects/agent-execution-not-found')
    expect(repository.createPage).not.toHaveBeenCalled()
  })
})

describe('Wiki work linkage', () => {
  beforeEach(() => {
    repository.retrievePageBySlug.mockResolvedValue(null)
    repository.createPage.mockResolvedValue(pageRow())
    issuesMod.retrieve.mockResolvedValue({
      data: { id: 'issue', projectId: project.id },
      error: null,
    })
    deliveryMod.retrieveRun.mockResolvedValue({
      data: { issueId: 'issue', projectId: project.id },
      error: null,
    })
  })
  it('allows same-Project Issue and Run links', async () => {
    const result = await service.createPage('org_1', project.id, {
      title: 'Architecture',
      body: 'Design',
      issueId: 'issue',
      implementationRunId: 'run',
    })
    expect(result.error).toBeNull()
    expect(repository.createPage).toHaveBeenCalledWith(
      expect.objectContaining({ issueId: 'issue', implementationRunId: 'run' })
    )
  })
  it('rejects foreign Project Issues before persistence', async () => {
    issuesMod.retrieve.mockResolvedValue({
      data: { projectId: 'foreign' },
      error: null,
    })
    const result = await service.createPage('org_1', project.id, {
      title: 'Architecture',
      body: 'Design',
      issueId: 'issue',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(repository.createPage).not.toHaveBeenCalled()
  })
  it('rejects Runs for a different Issue', async () => {
    deliveryMod.retrieveRun.mockResolvedValue({
      data: { issueId: 'other', projectId: project.id },
      error: null,
    })
    const result = await service.createPage('org_1', project.id, {
      title: 'Architecture',
      body: 'Design',
      issueId: 'issue',
      implementationRunId: 'run',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(repository.createPage).not.toHaveBeenCalled()
  })
  it('validates a changed Issue against the existing Run before moving a document', async () => {
    repository.retrievePageById.mockResolvedValue(
      pageRow({ issueId: 'original', implementationRunId: 'run' })
    )
    deliveryMod.retrieveRun.mockResolvedValue({
      data: { issueId: 'original', projectId: project.id },
      error: null,
    })
    const result = await service.updatePage('org_1', project.id, 'wpg_1', {
      issueId: 'issue',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(repository.updatePage).not.toHaveBeenCalled()
  })
})
