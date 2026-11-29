import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  repository: { resolvePageRef: vi.fn() },
  delivery: { syncDecisionMentions: vi.fn() },
  revisions: {
    getRevisionWithSections: vi.fn(),
    getPageSections: vi.fn(),
    getDraftForRun: vi.fn(),
    createDraft: vi.fn(),
    publishRevision: vi.fn(),
    discardRevision: vi.fn(),
    discardDraftsForRun: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../docs.repository.js', () => mocks.repository)
vi.mock('../docs.revisions.repository.js', () => mocks.revisions)
vi.mock('../../delivery/delivery.decision-references.js', () => mocks.delivery)

const service = await import('../docs.revisions.js')

function revisionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'drv_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    pageId: 'dpg_1',
    state: 'draft',
    runId: 'imprun_1',
    executionId: 'agex_1',
    branch: 'feature/x',
    pullRequestUrl: null,
    baseRevision: 'drv_0',
    headRevision: null,
    mergeRevision: null,
    draftedByKind: 'execution',
    draftedById: 'agex_1',
    createdAt: 1n,
    publishedAt: null,
    ...overrides,
  }
}

function sectionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'drs_1',
    revisionId: 'drv_1',
    sectionId: 'dsec_1',
    key: 'body',
    title: 'Body',
    order: 0,
    owner: 'authored',
    bodyMarkdown: '# Hello',
    contentFormat: 'markdown',
    version: 2,
    ...overrides,
  }
}

const page = {
  id: 'dpg_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  publishedRevisionId: 'drv_0',
}

const draftInput = {
  runId: 'imprun_1',
  executionId: 'agex_1',
  branch: 'feature/x',
  pullRequestUrl: null,
  draftedBy: { kind: 'execution' as const, id: 'agex_1' },
  sections: [
    {
      sectionId: 'dsec_1',
      key: 'body',
      title: 'Body',
      order: 0,
      owner: 'authored' as const,
      bodyMarkdown: '# Revised',
      contentFormat: 'markdown' as const,
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  mocks.repository.resolvePageRef.mockResolvedValue({ page })
  mocks.revisions.getPageSections.mockResolvedValue([
    { id: 'dsec_1', key: 'body', version: 1 },
  ])
  mocks.revisions.getDraftForRun.mockResolvedValue(null)
})

describe('createDraft', () => {
  it('pins the published base and bumps section versions', async () => {
    mocks.revisions.createDraft.mockImplementation(
      async (
        revision: Record<string, unknown>,
        sections: Array<Record<string, unknown>>
      ) => ({
        revision: revisionRow(revision),
        sections: sections.map((section, index) =>
          sectionRow({ ...section, id: `drs_new_${index}` })
        ),
      })
    )

    const result = await service.createDraft(
      'org_1',
      'prj_1',
      'live',
      draftInput
    )

    expect(result.error).toBeNull()
    expect(result.data?.state).toBe('draft')
    expect(result.data?.baseRevision).toBe('drv_0')
    const [, sections] = mocks.revisions.createDraft.mock.calls[0]
    expect(sections).toEqual([
      expect.objectContaining({
        sectionId: 'dsec_1',
        key: 'body',
        version: 2,
        bodyMarkdown: '# Revised',
      }),
    ])
  })

  it('rejects a second open draft for the same Run and page', async () => {
    mocks.revisions.getDraftForRun.mockResolvedValue({
      revision: revisionRow(),
      sections: [],
    })

    const result = await service.createDraft(
      'org_1',
      'prj_1',
      'live',
      draftInput
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/docs-draft-conflict')
    expect(mocks.revisions.createDraft).not.toHaveBeenCalled()
  })

  it('rejects duplicate section keys and missing pages', async () => {
    const dupes = await service.createDraft('org_1', 'prj_1', 'live', {
      ...draftInput,
      sections: [draftInput.sections[0], draftInput.sections[0]],
    })
    expect(dupes.error?.code).toBe('projects/invalid-request')

    mocks.repository.resolvePageRef.mockResolvedValue(null)
    const missing = await service.createDraft(
      'org_1',
      'prj_1',
      'missing',
      draftInput
    )
    expect(missing.error?.code).toBe('projects/docs-page-not-found')
  })
})

describe('publishDraft', () => {
  it('promotes a draft with the merge revision', async () => {
    mocks.revisions.getRevisionWithSections.mockResolvedValue({
      revision: revisionRow(),
      sections: [sectionRow()],
    })
    mocks.revisions.publishRevision.mockResolvedValue({
      revision: revisionRow({
        state: 'published',
        mergeRevision: 'sha_merge',
        publishedAt: 2n,
      }),
      sections: [sectionRow()],
    })

    const result = await service.publishDraft('org_1', 'prj_1', 'drv_1', {
      mergeRevision: 'sha_merge',
    })

    expect(result.error).toBeNull()
    expect(result.data?.state).toBe('published')
    expect(result.data?.mergeRevision).toBe('sha_merge')
    expect(mocks.revisions.publishRevision).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'dpg_1',
      'drv_1',
      expect.objectContaining({ mergeRevision: 'sha_merge' })
    )
  })

  it('delegates compatible publication replay and rejects missing revisions', async () => {
    mocks.revisions.getRevisionWithSections.mockResolvedValueOnce({
      revision: revisionRow({ state: 'published' }),
      sections: [],
    })
    const published = await service.publishDraft('org_1', 'prj_1', 'drv_0', {
      mergeRevision: 'sha',
    })
    expect(published.error).toBeNull()

    mocks.revisions.getRevisionWithSections.mockResolvedValueOnce(null)
    const missing = await service.publishDraft('org_1', 'prj_1', 'drv_x', {
      mergeRevision: 'sha',
    })
    expect(missing.error?.code).toBe('projects/docs-revision-not-found')
  })

  it('syncs decision mentions on publication with relation documents (10a)', async () => {
    mocks.revisions.getRevisionWithSections.mockResolvedValue({
      revision: revisionRow(),
      sections: [
        sectionRow({
          bodyMarkdown: 'Mentions [[decision:PLANKEY/D01]] in body',
        }),
      ],
    })
    mocks.revisions.publishRevision.mockResolvedValue({
      revision: revisionRow({ state: 'published' }),
      sections: [
        sectionRow({
          bodyMarkdown: 'Mentions [[decision:PLANKEY/D01]] in body',
        }),
      ],
    })

    const result = await service.publishDraft('org_1', 'prj_1', 'drv_1', {
      mergeRevision: 'sha_1',
    })
    expect(result.error).toBeNull()
    expect(mocks.delivery.syncDecisionMentions).toHaveBeenCalledWith(
      'ten_1',
      {
        targetType: 'doc',
        targetId: 'dpg_1',
        projectId: 'prj_1',
        planId: null,
        markdown: 'Mentions [[decision:PLANKEY/D01]] in body',
        relation: 'documents',
      },
      expect.objectContaining({ executionId: 'agex_1' })
    )
  })
})

describe('discardDraft', () => {
  it('discards drafts and abandons every draft of a Run', async () => {
    mocks.revisions.getRevisionWithSections.mockResolvedValue({
      revision: revisionRow(),
      sections: [],
    })
    mocks.revisions.discardRevision.mockResolvedValue(
      revisionRow({ state: 'discarded' })
    )
    mocks.revisions.discardDraftsForRun.mockResolvedValue(3)

    const one = await service.discardDraft('org_1', 'prj_1', 'drv_1')
    expect(one.error).toBeNull()
    expect(one.data?.state).toBe('discarded')

    const many = await service.discardDraftsForRun('org_1', 'prj_1', 'imprun_1')
    expect(many.data).toEqual({ discarded: 3 })
  })

  it('refuses to discard published revisions', async () => {
    mocks.revisions.getRevisionWithSections.mockResolvedValue({
      revision: revisionRow({ state: 'published' }),
      sections: [],
    })

    const result = await service.discardDraft('org_1', 'prj_1', 'drv_0')

    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.revisions.discardRevision).not.toHaveBeenCalled()
  })
})

describe('getReviewDraft', () => {
  it('returns the draft, its base, and the section diff', async () => {
    mocks.revisions.getDraftForRun.mockResolvedValue({
      revision: revisionRow(),
      sections: [
        sectionRow({ key: 'body', bodyMarkdown: '# Revised' }),
        sectionRow({
          key: 'added',
          sectionId: null,
          title: 'Added',
          bodyMarkdown: 'New',
          version: 1,
        }),
      ],
    })
    mocks.revisions.getRevisionWithSections.mockResolvedValue({
      revision: revisionRow({ id: 'drv_0', state: 'published' }),
      sections: [sectionRow({ key: 'body', bodyMarkdown: '# Hello' })],
    })

    const result = await service.getReviewDraft(
      'org_1',
      'prj_1',
      'live',
      'imprun_1'
    )

    expect(result.error).toBeNull()
    expect(result.data?.revision.id).toBe('drv_1')
    expect(result.data?.baseRevision?.id).toBe('drv_0')
    expect(result.data?.diff).toEqual([
      expect.objectContaining({ key: 'added', change: 'added' }),
      expect.objectContaining({
        key: 'body',
        change: 'changed',
        beforeBody: '# Hello',
        afterBody: '# Revised',
      }),
    ])
  })

  it('reports missing drafts and baseless first revisions', async () => {
    const missing = await service.getReviewDraft(
      'org_1',
      'prj_1',
      'live',
      'imprun_9'
    )
    expect(missing.error?.code).toBe('projects/docs-revision-not-found')

    mocks.revisions.getDraftForRun.mockResolvedValue({
      revision: revisionRow({ baseRevision: null }),
      sections: [sectionRow()],
    })
    mocks.repository.resolvePageRef.mockResolvedValue({
      page: { ...page, publishedRevisionId: null },
    })
    const baseless = await service.getReviewDraft(
      'org_1',
      'prj_1',
      'live',
      'imprun_1'
    )
    expect(baseless.data?.baseRevision).toBeNull()
    expect(baseless.data?.diff).toEqual([
      expect.objectContaining({ key: 'body', change: 'added' }),
    ])
  })
})

describe('diffRevisionSections', () => {
  it('classifies added, removed, changed, and unchanged sections', () => {
    expect(
      service.diffRevisionSections(
        [
          { key: 'same', title: 'Same', bodyMarkdown: 'x' },
          { key: 'edit', title: 'Edit', bodyMarkdown: 'old' },
          { key: 'gone', title: 'Gone', bodyMarkdown: 'y' },
        ],
        [
          { key: 'same', title: 'Same', bodyMarkdown: 'x' },
          { key: 'edit', title: 'Edit', bodyMarkdown: 'new' },
          { key: 'fresh', title: 'Fresh', bodyMarkdown: 'z' },
        ]
      )
    ).toEqual([
      expect.objectContaining({ key: 'edit', change: 'changed' }),
      expect.objectContaining({ key: 'fresh', change: 'added' }),
      expect.objectContaining({ key: 'gone', change: 'removed' }),
      expect.objectContaining({ key: 'same', change: 'unchanged' }),
    ])
  })

  it('treats title-only edits as changed', () => {
    const [entry] = service.diffRevisionSections(
      [{ key: 'k', title: 'Before', bodyMarkdown: 'x' }],
      [{ key: 'k', title: 'After', bodyMarkdown: 'x' }]
    )
    expect(entry?.change).toBe('changed')
    expect(entry?.beforeTitle).toBe('Before')
    expect(entry?.afterTitle).toBe('After')
  })
})
