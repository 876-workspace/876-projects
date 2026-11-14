import type { DocsApplyPatchInput } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  software: { findEntityById: vi.fn(), setEntityDocDepth: vi.fn() },
  pages: { resolvePageRef: vi.fn() },
  revisions: { getPageSections: vi.fn(), getDraftForRun: vi.fn() },
  apply: {
    findPageByKey: vi.fn(),
    createPage: vi.fn(),
    getObligation: vi.fn(),
    upsertDraftSections: vi.fn(),
    attestObligation: vi.fn(),
    blockObligation: vi.fn(),
    waiveObligation: vi.fn(),
  },
  issues: { create: vi.fn() },
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../software/index.js', () => mocks.software)
vi.mock('../docs.repository.js', () => mocks.pages)
vi.mock('../docs.revisions.repository.js', () => mocks.revisions)
vi.mock('../docs.apply.repository.js', () => mocks.apply)
vi.mock('../../issues/index.js', () => mocks.issues)

const apply = await import('../docs.apply.js')

const PAGE = {
  id: 'dpg_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  key: 'live-presence',
  publishedRevisionId: 'drv_pub',
}

function liveSection(overrides: Record<string, unknown> = {}) {
  return {
    id: 'dsec_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    pageId: 'dpg_1',
    key: 'overview',
    title: 'Overview',
    order: 1,
    owner: 'authored',
    version: 3,
    ...overrides,
  }
}

function setup() {
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({
    id: 'prj_1',
    key: 'demo',
  })
  mocks.pages.resolvePageRef.mockResolvedValue({ page: PAGE })
  mocks.revisions.getPageSections.mockResolvedValue([liveSection()])
  mocks.revisions.getDraftForRun.mockResolvedValue(null)
  mocks.apply.upsertDraftSections.mockImplementation(
    async (
      _draftId: string | null,
      revision: { id: string },
      sections: Array<{
        key: string
        sectionId: string | null
        version: number
      }>
    ) => ({
      revision: { ...revision, state: 'draft' },
      sections: sections.map((s) => ({ ...s, order: 1 })),
    })
  )
}

const NEW_SECTION = {
  key: 'overview',
  title: 'Overview',
  order: 1,
  owner: 'authored' as const,
  bodyMarkdown: 'New page.',
  contentFormat: 'markdown' as const,
}

const PATCH_BASE: DocsApplyPatchInput = {
  operation: 'patch',
  pageRef: 'live-presence',
  sections: [
    {
      key: 'overview',
      title: 'Overview',
      order: 1,
      owner: 'authored',
      bodyMarkdown: 'Updated presence notes.',
      contentFormat: 'markdown',
      expectedVersion: 3,
    },
  ],
  runId: 'run_1',
  executionId: 'exe_1',
  draftedBy: { kind: 'execution', id: 'exe_1' },
}

beforeEach(() => {
  vi.clearAllMocks()
  setup()
})

describe('applyDocsOperation patch', () => {
  it('refuses an existing-section overwrite without an observed version', async () => {
    const result = await apply.applyPatch('org_1', 'demo', {
      ...PATCH_BASE,
      sections: [{ ...PATCH_BASE.sections[0]!, expectedVersion: undefined }],
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.apply.upsertDraftSections).not.toHaveBeenCalled()
  })
  it('writes a draft revision against the resolved page', async () => {
    const result = await apply.applyPatch('org_1', 'demo', {
      ...PATCH_BASE,
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      object: 'projects.docs-apply',
      operation: 'patch',
      pageId: 'dpg_1',
      pageKey: 'live-presence',
      pageCreated: false,
      revisionState: 'draft',
    })
    expect(result.data!.operation).toBe('patch')
    if (result.data!.operation !== 'patch') return
    expect(result.data!.sections).toEqual([
      { key: 'overview', sectionId: 'dsec_1', version: 4 },
    ])
    const upsert = mocks.apply.upsertDraftSections.mock.calls[0]!
    expect(upsert[0]).toBeNull()
    expect(upsert[1]).toMatchObject({
      pageId: 'dpg_1',
      runId: 'run_1',
      executionId: 'exe_1',
      baseRevision: 'drv_pub',
    })
  })

  it('appends to the open run draft instead of conflicting', async () => {
    mocks.revisions.getDraftForRun.mockResolvedValue({
      revision: { id: 'drv_open', state: 'draft' },
      sections: [],
    })
    const result = await apply.applyPatch('org_1', 'demo', {
      ...PATCH_BASE,
    })
    expect(result.error).toBeNull()
    expect(mocks.apply.upsertDraftSections.mock.calls[0]![0]).toBe('drv_open')
  })

  it('creates the page when createPage is given', async () => {
    mocks.apply.findPageByKey.mockResolvedValue(null)
    mocks.software.findEntityById.mockResolvedValue({ id: 'swent_1' })
    mocks.apply.createPage.mockResolvedValue({
      ...PAGE,
      id: 'dpg_2',
      key: 'live-admission',
    })
    mocks.revisions.getPageSections.mockResolvedValue([])
    const { pageRef: _pageRef, ...rest } = PATCH_BASE
    const result = await apply.applyPatch('org_1', 'demo', {
      ...rest,
      sections: [
        {
          key: 'overview',
          title: 'Overview',
          order: 1,
          owner: 'authored',
          bodyMarkdown: 'New page.',
          contentFormat: 'markdown',
        },
      ],
      createPage: {
        key: 'live-admission',
        title: 'Admission',
        summary: 'Admission protocol and lifecycle rules.',
        entityId: 'swent_1',
        mode: 'explanation',
        audience: 'developer',
        visibility: 'internal',
      },
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ pageCreated: true, pageId: 'dpg_2' })
    expect(mocks.apply.createPage).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'live-admission',
        entityId: 'swent_1',
        lifecycle: 'active',
      }),
      undefined
    )
    expect(mocks.software.setEntityDocDepth).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'swent_1',
      'outline',
      'dpg_2',
      undefined
    )
  })

  it.each(['products/x', 'maintain', 'new', 'revisions/1', 'sets/guides'])(
    'rejects the reserved page key %s',
    async (key) => {
      mocks.apply.findPageByKey.mockResolvedValue(null)
      const { pageRef: _pageRef, ...rest } = PATCH_BASE
      const result = await apply.applyPatch('org_1', 'demo', {
        ...rest,
        sections: [NEW_SECTION],
        createPage: {
          key,
          title: 'Reserved',
          summary: 'A page with a reserved key.',
          mode: 'overview',
          audience: 'developer',
          visibility: 'internal',
        },
      })
      expect(result.error?.code).toBe('projects/docs-page-key-reserved')
      expect(mocks.apply.createPage).not.toHaveBeenCalled()
    }
  )

  it('accepts a key that only contains a reserved word', async () => {
    mocks.apply.findPageByKey.mockResolvedValue(null)
    mocks.software.findEntityById.mockResolvedValue({ id: 'swent_1' })
    mocks.apply.createPage.mockResolvedValue({
      ...PAGE,
      id: 'dpg_3',
      key: 'api/errors',
    })
    mocks.revisions.getPageSections.mockResolvedValue([])
    const { pageRef: _pageRef, ...rest } = PATCH_BASE
    const result = await apply.applyPatch('org_1', 'demo', {
      ...rest,
      sections: [NEW_SECTION],
      createPage: {
        key: 'api/errors',
        title: 'Errors',
        summary: 'Error codes.',
        entityId: 'swent_1',
        mode: 'reference',
        audience: 'developer',
        visibility: 'internal',
      },
    })
    expect(result.error).toBeNull()
    expect(mocks.apply.createPage).toHaveBeenCalled()
  })

  it('rejects a cyclic parent chain before creating a page', async () => {
    mocks.apply.findPageByKey.mockResolvedValue(null)
    mocks.pages.resolvePageRef.mockResolvedValue({
      page: { ...PAGE, parentPageId: 'parent' },
    })
    const { pageRef: _pageRef, ...rest } = PATCH_BASE
    const result = await apply.applyPatch('org_1', 'demo', {
      ...rest,
      createPage: {
        key: 'child',
        title: 'Child',
        summary: 'Child page summary.',
        parentPageId: 'parent',
        mode: 'overview',
        audience: 'developer',
        visibility: 'internal',
      },
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.apply.createPage).not.toHaveBeenCalled()
  })

  it('rejects createPage when summary is missing or empty', async () => {
    const { pageRef: _pageRef, ...rest } = PATCH_BASE
    const missing = await apply.applyPatch('org_1', 'demo', {
      ...rest,
      createPage: {
        key: 'no-summary',
        title: 'No Summary',
        mode: 'overview',
        audience: 'developer',
        visibility: 'internal',
      } as unknown as DocsApplyPatchInput['createPage'],
    })
    expect(missing.error?.code).toBe('projects/invalid-request')
    expect(mocks.apply.createPage).not.toHaveBeenCalled()

    const whitespaceOnly = await apply.applyPatch('org_1', 'demo', {
      ...rest,
      createPage: {
        key: 'ws-summary',
        title: 'WS Summary',
        summary: '   ',
        mode: 'overview',
        audience: 'developer',
        visibility: 'internal',
      },
    })
    expect(whitespaceOnly.error?.code).toBe('projects/invalid-request')
    expect(mocks.apply.createPage).not.toHaveBeenCalled()
  })

  it('rejects createPage when summary exceeds 160 characters', async () => {
    const { pageRef: _pageRef, ...rest } = PATCH_BASE
    const tooLong = await apply.applyPatch('org_1', 'demo', {
      ...rest,
      createPage: {
        key: 'long-summary',
        title: 'Long Summary',
        summary: 'A'.repeat(161),
        mode: 'overview',
        audience: 'developer',
        visibility: 'internal',
      },
    })
    expect(tooLong.error?.code).toBe('projects/invalid-request')
    expect(mocks.apply.createPage).not.toHaveBeenCalled()
  })

  it('rejects duplicate section keys in one call', async () => {
    const result = await apply.applyPatch('org_1', 'demo', {
      ...PATCH_BASE,
      sections: [PATCH_BASE.sections[0], PATCH_BASE.sections[0]],
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
  })

  it('rejects patching a generator-owned section', async () => {
    mocks.revisions.getPageSections.mockResolvedValue([
      liveSection({ owner: 'generated-openapi' }),
    ])
    const result = await apply.applyPatch('org_1', 'demo', {
      ...PATCH_BASE,
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(mocks.apply.upsertDraftSections).not.toHaveBeenCalled()
  })

  it('returns a section conflict on stale expected versions', async () => {
    const result = await apply.applyPatch('org_1', 'demo', {
      ...PATCH_BASE,
      sections: [{ ...PATCH_BASE.sections[0], expectedVersion: 2 }],
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/docs-section-conflict',
    })
  })

  it('returns page-not-found for unknown page refs', async () => {
    mocks.pages.resolvePageRef.mockResolvedValue(null)
    const result = await apply.applyPatch('org_1', 'demo', {
      ...PATCH_BASE,
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/docs-page-not-found',
    })
  })

  it('rejects delivery-style patches before any write', async () => {
    mocks.apply.findPageByKey.mockResolvedValue(null)
    mocks.revisions.getPageSections.mockResolvedValue([])
    const { pageRef: _pageRef, ...rest } = PATCH_BASE
    const result = await apply.applyPatch('org_1', 'demo', {
      ...rest,
      sections: [
        {
          key: 'overview',
          title: 'Todo',
          order: 1,
          owner: 'authored',
          bodyMarkdown:
            '# Changed files\n- [ ] update the resolver\nAdmission binds sessions.',
          contentFormat: 'markdown',
        },
      ],
      createPage: {
        key: 'dirty-page',
        title: 'Dirty',
        summary: 'Dirty page summary.',
        mode: 'overview',
        audience: 'developer',
        visibility: 'internal',
      },
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'sections',
    })
    expect(mocks.apply.createPage).not.toHaveBeenCalled()
    expect(mocks.apply.upsertDraftSections).not.toHaveBeenCalled()
    expect(mocks.software.setEntityDocDepth).not.toHaveBeenCalled()
  })

  it('warns on narration without blocking the patch', async () => {
    const result = await apply.applyPatch('org_1', 'demo', {
      ...PATCH_BASE,
      sections: [
        {
          ...PATCH_BASE.sections[0]!,
          bodyMarkdown:
            'Admission currently binds an execution to a native session before repository work starts; see follow-up PROJ-123 for the remaining rollout detail.',
        },
      ],
    })
    expect(result.error).toBeNull()
    expect(result.data!.operation).toBe('patch')
    if (result.data!.operation !== 'patch') return
    expect(result.data!.warnings.map((warning) => warning.code).sort()).toEqual(
      ['issue-ref', 'time-relative']
    )
  })

  it('stores the patch reason on the draft revision', async () => {
    const result = await apply.applyPatch('org_1', 'demo', {
      ...PATCH_BASE,
      reason: 'Admission behavior changed with the lease fix.',
    })
    expect(result.error).toBeNull()
    expect(mocks.apply.upsertDraftSections.mock.calls[0]![1]).toMatchObject({
      reason: 'Admission behavior changed with the lease fix.',
    })
  })
})
