import type {
  DocsApplyAttestInput,
  DocsApplyBlockedInput,
  DocsApplyPatchInput,
  DocsApplyWaiveInput,
} from '@876/projects/contracts'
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
    const result = await apply.applyDocsOperation('org_1', 'demo', {
      ...PATCH_BASE,
      sections: [{ ...PATCH_BASE.sections[0]!, expectedVersion: undefined }],
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.apply.upsertDraftSections).not.toHaveBeenCalled()
  })
  it('writes a draft revision against the resolved page', async () => {
    const result = await apply.applyDocsOperation('org_1', 'demo', {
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
    const result = await apply.applyDocsOperation('org_1', 'demo', {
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
    const result = await apply.applyDocsOperation('org_1', 'demo', {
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

  it('rejects a cyclic parent chain before creating a page', async () => {
    mocks.apply.findPageByKey.mockResolvedValue(null)
    mocks.pages.resolvePageRef.mockResolvedValue({
      page: { ...PAGE, parentPageId: 'parent' },
    })
    const { pageRef: _pageRef, ...rest } = PATCH_BASE
    const result = await apply.applyDocsOperation('org_1', 'demo', {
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
    const missing = await apply.applyDocsOperation('org_1', 'demo', {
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

    const whitespaceOnly = await apply.applyDocsOperation('org_1', 'demo', {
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
    const tooLong = await apply.applyDocsOperation('org_1', 'demo', {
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
    const result = await apply.applyDocsOperation('org_1', 'demo', {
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
    const result = await apply.applyDocsOperation('org_1', 'demo', {
      ...PATCH_BASE,
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(mocks.apply.upsertDraftSections).not.toHaveBeenCalled()
  })

  it('returns a section conflict on stale expected versions', async () => {
    const result = await apply.applyDocsOperation('org_1', 'demo', {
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
    const result = await apply.applyDocsOperation('org_1', 'demo', {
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
    const result = await apply.applyDocsOperation('org_1', 'demo', {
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
    const result = await apply.applyDocsOperation('org_1', 'demo', {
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
    const result = await apply.applyDocsOperation('org_1', 'demo', {
      ...PATCH_BASE,
      reason: 'Admission behavior changed with the lease fix.',
    })
    expect(result.error).toBeNull()
    expect(mocks.apply.upsertDraftSections.mock.calls[0]![1]).toMatchObject({
      reason: 'Admission behavior changed with the lease fix.',
    })
  })
})

describe('applyDocsOperation attest', () => {
  const ATTEST: DocsApplyAttestInput = {
    operation: 'attest',
    runId: 'run_1',
    obligationId: 'dobl_1',
    sectionKeys: ['overview'],
    reason: 'Recovery behavior unchanged.',
    sourceRevision: 'sha2',
    actor: { kind: 'execution', id: 'exe_1' },
  }

  function openObligation(overrides: Record<string, unknown> = {}) {
    return {
      id: 'dobl_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      runId: 'run_1',
      issueId: null,
      entityId: 'swent_1',
      pageId: 'dpg_1',
      tier: 2,
      impactKind: 'binding',
      sectionKeys: ['overview'],
      sourceRevision: 'sha2',
      sourceFingerprint: null,
      state: 'open',
      reason: 'binding hit',
      ...overrides,
    }
  }

  beforeEach(() => {
    mocks.apply.getObligation.mockResolvedValue(openObligation())
    mocks.apply.attestObligation.mockResolvedValue({ id: 'datt_1' })
  })

  it('records the attestation and resolves the obligation', async () => {
    const result = await apply.applyDocsOperation('org_1', 'demo', {
      ...ATTEST,
    })
    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.docs-apply',
      operation: 'attest',
      obligationId: 'dobl_1',
      attestationId: 'datt_1',
      state: 'attested',
    })
    expect(mocks.apply.attestObligation).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'dobl_1',
      expect.objectContaining({
        obligationId: 'dobl_1',
        reason: 'Recovery behavior unchanged.',
        actorKind: 'execution',
      }),
      expect.anything()
    )
  })

  it('returns obligation-not-found for unknown obligations', async () => {
    mocks.apply.getObligation.mockResolvedValue(null)
    const result = await apply.applyDocsOperation('org_1', 'demo', {
      ...ATTEST,
    })
    expect(result.error).toMatchObject({
      code: 'projects/docs-obligation-not-found',
    })
  })

  it('rejects cross-run attestation', async () => {
    mocks.apply.getObligation.mockResolvedValue(
      openObligation({ runId: 'run_other' })
    )
    const result = await apply.applyDocsOperation('org_1', 'demo', {
      ...ATTEST,
    })
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(mocks.apply.attestObligation).not.toHaveBeenCalled()
  })

  it('rejects attestation of resolved obligations', async () => {
    mocks.apply.getObligation.mockResolvedValue(
      openObligation({ state: 'attested' })
    )
    const result = await apply.applyDocsOperation('org_1', 'demo', {
      ...ATTEST,
    })
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
  })
})

describe('applyDocsOperation blocked', () => {
  const BLOCKED: DocsApplyBlockedInput = {
    operation: 'blocked',
    runId: 'run_1',
    obligationId: 'dobl_1',
    blockReason: 'generator-failed',
    detail: 'OpenAPI generator crashed.',
    actor: { kind: 'execution', id: 'exe_1' },
  }

  beforeEach(() => {
    mocks.apply.getObligation.mockResolvedValue({
      id: 'dobl_1',
      runId: 'run_1',
      issueId: 'iss_1',
      entityId: 'swent_1',
      pageId: 'dpg_1',
      tier: 1,
      impactKind: 'contract',
      sectionKeys: ['reference'],
      sourceRevision: 'sha2',
      sourceFingerprint: 'fp1:openapi:abc',
      state: 'open',
      reason: 'contract changed',
    })
    mocks.apply.blockObligation.mockResolvedValue(true)
    mocks.issues.create.mockResolvedValue({
      data: { id: 'iss_debt' },
      error: null,
    })
  })

  it('transitions to blocked and opens a Docs-debt Issue', async () => {
    const result = await apply.applyDocsOperation('org_1', 'demo', {
      ...BLOCKED,
    })
    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.docs-apply',
      operation: 'blocked',
      obligationId: 'dobl_1',
      debtIssueId: 'iss_debt',
      state: 'blocked',
    })
    expect(mocks.issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ projectId: 'prj_1' })
    )
    const body = mocks.issues.create.mock.calls[0]![1] as {
      title: string
      description: string
    }
    expect(body.title).toContain('Docs debt')
    expect(body.description).toContain('dobl_1')
    expect(body.description).toContain('run_1')
    expect(body.description).toContain('generator-failed')
    expect(body.description).toContain('fp1:openapi:abc')
    expect(body.description).toContain('OpenAPI generator crashed.')
  })

  it('returns obligation-not-found for unknown obligations', async () => {
    mocks.apply.getObligation.mockResolvedValue(null)
    const result = await apply.applyDocsOperation('org_1', 'demo', {
      ...BLOCKED,
    })
    expect(result.error).toMatchObject({
      code: 'projects/docs-obligation-not-found',
    })
    expect(mocks.issues.create).not.toHaveBeenCalled()
  })
})

describe('applyDocsOperation waive', () => {
  const WAIVE: DocsApplyWaiveInput = {
    operation: 'waive',
    runId: 'run_1',
    obligationId: 'dobl_1',
    reason: 'Contract ships behind a flag; Docs follow in the rollout Run.',
    grantedBy: { kind: 'user', id: 'usr_1' },
  }

  beforeEach(() => {
    mocks.apply.getObligation.mockResolvedValue({
      id: 'dobl_1',
      runId: 'run_1',
      pageId: 'dpg_1',
      tier: 1,
      state: 'open',
    })
    mocks.apply.waiveObligation.mockResolvedValue({ id: 'dwvr_1' })
  })

  it('records the waiver audit row and resolves the obligation', async () => {
    const result = await apply.applyDocsOperation('org_1', 'demo', { ...WAIVE })
    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.docs-apply',
      operation: 'waive',
      obligationId: 'dobl_1',
      waiverId: 'dwvr_1',
      state: 'waived',
    })
    expect(mocks.apply.waiveObligation).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'dobl_1',
      expect.objectContaining({
        obligationId: 'dobl_1',
        pageId: 'dpg_1',
        reason: WAIVE.reason,
        grantedByKind: 'user',
        grantedById: 'usr_1',
      }),
      expect.anything()
    )
  })

  it('rejects execution-granted waivers', async () => {
    const result = await apply.applyDocsOperation('org_1', 'demo', {
      ...WAIVE,
      grantedBy: { kind: 'execution', id: 'exe_1' },
    })
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(mocks.apply.waiveObligation).not.toHaveBeenCalled()
  })

  it('returns obligation-not-found for unknown obligations', async () => {
    mocks.apply.getObligation.mockResolvedValue(null)
    const result = await apply.applyDocsOperation('org_1', 'demo', { ...WAIVE })
    expect(result.error).toMatchObject({
      code: 'projects/docs-obligation-not-found',
    })
  })

  it('rejects cross-run waivers', async () => {
    mocks.apply.getObligation.mockResolvedValue({
      id: 'dobl_1',
      runId: 'run_other',
      pageId: 'dpg_1',
      tier: 1,
      state: 'open',
    })
    const result = await apply.applyDocsOperation('org_1', 'demo', { ...WAIVE })
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(mocks.apply.waiveObligation).not.toHaveBeenCalled()
  })

  it('rejects waivers of resolved obligations', async () => {
    mocks.apply.getObligation.mockResolvedValue({
      id: 'dobl_1',
      runId: 'run_1',
      pageId: 'dpg_1',
      tier: 1,
      state: 'waived',
    })
    const result = await apply.applyDocsOperation('org_1', 'demo', { ...WAIVE })
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
  })
})
