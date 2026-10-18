import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  repository: {
    listRunObligations: vi.fn(),
    listRunRevisions: vi.fn(),
    markObligationsSatisfied: vi.fn(),
    reopenRevisionSatisfactions: vi.fn(),
  },
  context: { listPagesByEntityIds: vi.fn() },
  resolver: { listEntityBindings: vi.fn() },
}))

vi.mock('../docs.reconcile.repository.js', () => mocks.repository)
vi.mock('../docs.context.repository.js', () => mocks.context)
vi.mock('../docs.resolver.repository.js', () => mocks.resolver)

const reconcile = await import('../docs.reconcile.js')

function obligation(overrides: Record<string, unknown> = {}) {
  return {
    id: 'dobl_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    runId: 'run_1',
    issueId: null,
    entityId: 'swent_1',
    pageId: 'dpg_1',
    tier: 2,
    impactKind: 'binding-changed',
    sectionKeys: ['overview'],
    modes: ['explanation'],
    audiences: ['developer'],
    sourceRevision: 'sha2',
    sourceFingerprint: null,
    state: 'open',
    reason: 'Bound source changed.',
    createdAt: 3n,
    resolvedAt: null,
    ...overrides,
  }
}

function page(overrides: Record<string, unknown> = {}) {
  return {
    id: 'dpg_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    entityId: 'swent_1',
    sections: [
      {
        id: 'dsec_1',
        pageId: 'dpg_1',
        key: 'overview',
        owner: 'authored',
        sourceFingerprint: null,
      },
    ],
    ...overrides,
  }
}

function revision(overrides: Record<string, unknown> = {}) {
  return {
    id: 'drv_1',
    pageId: 'dpg_1',
    state: 'draft',
    sections: [{ key: 'overview' }],
    page: { id: 'dpg_1', entityId: 'swent_1' },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.repository.listRunObligations.mockResolvedValue([obligation()])
  mocks.repository.listRunRevisions.mockResolvedValue([revision()])
  mocks.repository.markObligationsSatisfied.mockResolvedValue(1)
  mocks.context.listPagesByEntityIds.mockResolvedValue([page()])
  mocks.resolver.listEntityBindings.mockResolvedValue([
    {
      bindingId: 'swbin_1',
      entityId: 'swent_1',
      contractFingerprint: 'fp1:text:abc',
    },
  ])
})

describe('evaluateRunDocs', () => {
  it('requires published evidence after merge even when a draft addressed completion', async () => {
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1', {
      publishedOnly: true,
    })
    expect(mocks.repository.reopenRevisionSatisfactions).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'run_1'
    )
    expect(result.health).toBe('failing')
    expect(result.counts.open).toBe(1)
    expect(mocks.repository.markObligationsSatisfied).not.toHaveBeenCalled()
  })
  it('does not count unchanged sections in a complete snapshot as Run evidence', async () => {
    mocks.repository.listRunRevisions.mockResolvedValue([
      revision({ sections: [{ key: 'overview', version: 2, baseVersion: 2 }] }),
    ])
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1')
    expect(result.health).toBe('failing')
    expect(mocks.repository.markObligationsSatisfied).not.toHaveBeenCalled()
  })

  it('retains published authored evidence after a generated refresh supersedes its revision', async () => {
    mocks.repository.listRunRevisions.mockResolvedValue([
      revision({ state: 'superseded', publishedAt: 5n }),
    ])
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1', {
      publishedOnly: true,
    })
    expect(result.health).toBe('clean')
    expect(result.evidence).toHaveLength(1)
  })
  it('satisfies open obligations with revision evidence and reports clean', async () => {
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1')
    expect(mocks.repository.markObligationsSatisfied).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'run_1',
      ['dobl_1'],
      expect.anything()
    )
    expect(result.counts).toEqual({
      open: 0,
      satisfied: 1,
      attested: 0,
      blocked: 0,
      waived: 0,
    })
    expect(result.health).toBe('clean')
    expect(result.evidence).toEqual([
      {
        docsRevisionId: 'drv_1',
        pageId: 'dpg_1',
        entityId: 'swent_1',
        obligationId: 'dobl_1',
      },
    ])
    expect(result.entityState.get('swent_1')).toBe('resolved')
  })

  it('leaves obligations open without covering revisions and reports failing', async () => {
    mocks.repository.listRunRevisions.mockResolvedValue([
      revision({ sections: [{ key: 'unrelated' }] }),
    ])
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1')
    expect(mocks.repository.markObligationsSatisfied).not.toHaveBeenCalled()
    expect(result.health).toBe('failing')
    expect(result.counts.open).toBe(1)
    expect(result.possiblyStaleSections).toEqual(['dsec_1'])
    expect(result.entityState.get('swent_1')).toBe('open')
  })

  it('satisfies Tier 1 obligations on fingerprint equality without new prose', async () => {
    mocks.repository.listRunObligations.mockResolvedValue([
      obligation({
        id: 'dobl_t1',
        tier: 1,
        impactKind: 'contract-changed',
        sectionKeys: ['reference'],
      }),
    ])
    mocks.repository.listRunRevisions.mockResolvedValue([])
    mocks.context.listPagesByEntityIds.mockResolvedValue([
      page({
        sections: [
          {
            id: 'dsec_ref',
            pageId: 'dpg_1',
            key: 'reference',
            owner: 'generated-openapi',
            sourceFingerprint: 'fp1:text:abc',
          },
        ],
      }),
    ])
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1')
    expect(mocks.repository.markObligationsSatisfied).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'run_1',
      ['dobl_t1'],
      expect.anything()
    )
    expect(result.health).toBe('clean')
  })

  it('refuses Tier 1 satisfaction from another entity fingerprint match', async () => {
    mocks.repository.listRunObligations.mockResolvedValue([
      obligation({
        id: 'dobl_t1',
        tier: 1,
        impactKind: 'contract-changed',
        sectionKeys: ['reference'],
      }),
    ])
    mocks.repository.listRunRevisions.mockResolvedValue([])
    mocks.context.listPagesByEntityIds.mockResolvedValue([
      page({
        id: 'dpg_other',
        entityId: 'swent_other',
        sections: [
          {
            id: 'dsec_other',
            pageId: 'dpg_other',
            key: 'reference',
            owner: 'generated-openapi',
            sourceFingerprint: 'fp1:text:abc',
          },
        ],
      }),
    ])
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1')
    expect(mocks.repository.markObligationsSatisfied).not.toHaveBeenCalled()
    expect(result.health).toBe('failing')
    expect(result.counts.open).toBe(1)
  })

  it('refuses Tier 1 satisfaction when the fingerprint sits on an unobligated key', async () => {
    mocks.repository.listRunObligations.mockResolvedValue([
      obligation({
        id: 'dobl_t1',
        tier: 1,
        impactKind: 'contract-changed',
        sectionKeys: ['reference'],
      }),
    ])
    mocks.repository.listRunRevisions.mockResolvedValue([])
    mocks.context.listPagesByEntityIds.mockResolvedValue([
      page({
        sections: [
          {
            id: 'dsec_ref',
            pageId: 'dpg_1',
            key: 'examples',
            owner: 'generated-openapi',
            sourceFingerprint: 'fp1:text:abc',
          },
        ],
      }),
    ])
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1')
    expect(mocks.repository.markObligationsSatisfied).not.toHaveBeenCalled()
    expect(result.health).toBe('failing')
  })

  it('flags divergent generated sections as stale', async () => {
    mocks.repository.listRunRevisions.mockResolvedValue([])
    mocks.context.listPagesByEntityIds.mockResolvedValue([
      page({
        sections: [
          {
            id: 'dsec_ref',
            pageId: 'dpg_1',
            key: 'reference',
            owner: 'generated-openapi',
            sourceFingerprint: 'fp1:text:stale',
          },
        ],
      }),
    ])
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1')
    expect(result.staleGeneratedSections).toEqual(['dsec_ref'])
    expect(result.health).toBe('failing')
  })

  it('reports needs-attention when only blocked obligations remain', async () => {
    mocks.repository.listRunObligations.mockResolvedValue([
      obligation({ id: 'dobl_b', state: 'blocked' }),
      obligation({ id: 'dobl_s', state: 'satisfied' }),
    ])
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1')
    expect(result.health).toBe('needs-attention')
    expect(result.counts).toEqual({
      open: 0,
      satisfied: 1,
      attested: 0,
      blocked: 1,
      waived: 0,
    })
    expect(mocks.repository.listRunRevisions).not.toHaveBeenCalled()
  })

  it('matches revisions through the obligated entity when pageId is null', async () => {
    mocks.repository.listRunObligations.mockResolvedValue([
      obligation({ pageId: null }),
    ])
    const result = await reconcile.evaluateRunDocs('ten_1', 'prj_1', 'run_1')
    expect(mocks.repository.markObligationsSatisfied).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'run_1',
      ['dobl_1'],
      expect.anything()
    )
    expect(result.health).toBe('clean')
  })
})

describe('getRunDocsDebt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('reports debt age and unresolved Tier 1 obligations', async () => {
    mocks.repository.listRunObligations.mockResolvedValue([
      obligation({
        id: 'dobl_t1_open',
        tier: 1,
        state: 'open',
        createdAt: 100n,
      }),
      obligation({
        id: 'dobl_t1_blocked',
        tier: 1,
        state: 'blocked',
        createdAt: 50n,
        resolvedAt: 60n,
      }),
      obligation({
        id: 'dobl_t1_waived',
        tier: 1,
        state: 'waived',
        createdAt: 10n,
        resolvedAt: 20n,
      }),
      obligation({
        id: 'dobl_t2_blocked',
        tier: 2,
        state: 'blocked',
        createdAt: 70n,
        resolvedAt: 80n,
      }),
    ])
    const result = await reconcile.getRunDocsDebt(
      'ten_1',
      'prj_1',
      'run_1',
      1000
    )
    expect(result.blocked).toBe(2)
    expect(result.oldestBlockedAt).toBe(60)
    // Open Tier 1 obligations keep the gate closed; explicitly blocked and waived
    // obligations clear it.
    expect(result.tier1Unresolved).toEqual(['dobl_t1_open'])
  })

  it('reports clean debt when nothing is blocked or Tier 1 open', async () => {
    mocks.repository.listRunObligations.mockResolvedValue([
      obligation({ id: 'dobl_s', tier: 1, state: 'satisfied' }),
      obligation({ id: 'dobl_w', tier: 1, state: 'waived' }),
    ])
    const result = await reconcile.getRunDocsDebt(
      'ten_1',
      'prj_1',
      'run_1',
      1000
    )
    expect(result).toEqual({
      blocked: 0,
      oldestBlockedAt: null,
      tier1Unresolved: [],
    })
  })
})
