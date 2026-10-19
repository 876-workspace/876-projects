import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  software: { listEntities: vi.fn() },
  context: {
    listPagesByEntityIds: vi.fn(),
    listCoveredPages: vi.fn(),
    countUnboundPages: vi.fn(),
  },
  reconcile: {
    countOpenObligationsByEntity: vi.fn(),
    listOpenProjectObligations: vi.fn(),
  },
  resolver: { listEntityFreshness: vi.fn() },
}))

vi.mock('../../software/index.js', () => mocks.software)
vi.mock('../docs.context.repository.js', () => mocks.context)
vi.mock('../docs.reconcile.repository.js', () => mocks.reconcile)
vi.mock('../docs.resolver.repository.js', () => mocks.resolver)

const coverage = await import('../docs.coverage.js')

function entity(overrides: Record<string, unknown> = {}) {
  return {
    id: 'swent_1',
    key: 'live-presence',
    name: 'Presence',
    kind: 'service',
    docDepth: 'stub',
    ...overrides,
  }
}

function page(overrides: Record<string, unknown> = {}) {
  return {
    id: 'dpg_1',
    entityId: 'swent_1',
    publishedRevisionId: null,
    ...overrides,
  }
}

function setup() {
  mocks.software.listEntities.mockResolvedValue([])
  mocks.context.listPagesByEntityIds.mockResolvedValue([])
  mocks.context.listCoveredPages.mockResolvedValue([])
  mocks.context.countUnboundPages.mockResolvedValue(0)
  mocks.reconcile.countOpenObligationsByEntity.mockResolvedValue(new Map())
  mocks.reconcile.listOpenProjectObligations.mockResolvedValue([])
  mocks.resolver.listEntityFreshness.mockResolvedValue(new Map())
}

beforeEach(() => {
  vi.clearAllMocks()
  setup()
})

describe('getProjectDocsCoverage', () => {
  it('resolves an empty catalog to zero coverage', async () => {
    const result = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    expect(result).toEqual({
      object: 'projects.docs-coverage',
      unboundPages: 0,
      obligations: [],
      conceptualAdvisories: [],
      counts: {
        total: 0,
        'needs-review': 0,
        'possibly-stale': 0,
        stub: 0,
        outline: 0,
        documented: 0,
      },
      entries: [],
      backfillQueue: [],
      truncated: false,
    })
  })

  it('derives states from doc depth and binding freshness', async () => {
    mocks.software.listEntities.mockResolvedValue([
      entity({ id: 'swent_1', key: 'live-presence', docDepth: 'stub' }),
      entity({ id: 'swent_2', key: 'live-admission', docDepth: 'outline' }),
      entity({ id: 'swent_3', key: 'billing-run', docDepth: 'documented' }),
      entity({ id: 'swent_4', key: 'stale-area', docDepth: 'documented' }),
    ])
    mocks.context.listPagesByEntityIds.mockResolvedValue([
      page({ id: 'dpg_2', entityId: 'swent_2', publishedRevisionId: null }),
      page({
        id: 'dpg_3',
        entityId: 'swent_3',
        publishedRevisionId: 'drv_pub',
      }),
    ])
    mocks.resolver.listEntityFreshness.mockResolvedValue(
      new Map([['swent_4', 'possibly-stale']])
    )
    const result = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    expect(result.counts).toEqual({
      total: 4,
      'needs-review': 0,
      'possibly-stale': 1,
      stub: 1,
      outline: 1,
      documented: 1,
    })
    const byId = new Map(result.entries.map((entry) => [entry.entityId, entry]))
    expect(byId.get('swent_1')).toMatchObject({
      state: 'stub',
      pageId: null,
      hasPublishedRevision: false,
    })
    expect(byId.get('swent_2')).toMatchObject({
      state: 'outline',
      pageId: 'dpg_2',
      hasPublishedRevision: false,
    })
    expect(byId.get('swent_3')).toMatchObject({
      state: 'documented',
      pageId: 'dpg_3',
      hasPublishedRevision: true,
    })
    // Freshness overrides stored depth: stale Docs sort as stale.
    expect(byId.get('swent_4')).toMatchObject({ state: 'possibly-stale' })
  })

  it('includes a bounded, prioritized list of open obligations and Docs debt', async () => {
    mocks.reconcile.listOpenProjectObligations.mockResolvedValue([
      {
        id: 'dobl_1',
        runId: 'run_1',
        entityId: 'swent_1',
        tier: 1,
        impactKind: 'contract',
        reason: 'Update the public request contract.',
        state: 'blocked',
        createdAt: 1792199000n,
      },
    ])
    const result = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    expect(mocks.reconcile.listOpenProjectObligations).toHaveBeenCalledWith(
      'ten_1',
      'prj_1'
    )
    expect(result.obligations).toEqual([
      {
        id: 'dobl_1',
        runId: 'run_1',
        entityId: 'swent_1',
        tier: 1,
        impactKind: 'contract',
        reason: 'Update the public request contract.',
        state: 'blocked',
        createdAt: 1792199000,
      },
    ])
  })

  it('orders the backfill queue by severity, domain, and pressure', async () => {
    mocks.software.listEntities.mockResolvedValue([
      entity({
        id: 'swent_docs',
        key: 'docs-guide',
        name: 'Docs guide',
        docDepth: 'stub',
      }),
      entity({
        id: 'swent_live',
        key: 'live-presence',
        name: 'Presence',
        docDepth: 'stub',
      }),
      entity({
        id: 'swent_run',
        key: 'delivery-run',
        name: 'Delivery run',
        docDepth: 'stub',
      }),
      entity({
        id: 'swent_stale',
        key: 'zzz-area',
        name: 'Zzz area',
        docDepth: 'documented',
      }),
      entity({
        id: 'swent_done',
        key: 'aaa-done',
        name: 'Aaa done',
        docDepth: 'documented',
      }),
    ])
    mocks.resolver.listEntityFreshness.mockResolvedValue(
      new Map([['swent_stale', 'needs-review']])
    )
    mocks.reconcile.countOpenObligationsByEntity.mockResolvedValue(
      new Map([
        ['swent_live', 2],
        ['swent_run', 5],
      ])
    )
    const result = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    // needs-review first; Live outranks delivery despite lower pressure;
    // documented entities never queue.
    expect(result.backfillQueue.map((entry) => entry.entityId)).toEqual([
      'swent_stale',
      'swent_live',
      'swent_run',
      'swent_docs',
    ])
    expect(
      result.backfillQueue.find((entry) => entry.entityId === 'swent_live')
    ).toMatchObject({ openObligations: 2 })
  })

  it('flags truncation past the entity limit', async () => {
    const rows = Array.from(
      { length: coverage.DOCS_COVERAGE_ENTITY_LIMIT + 1 },
      (_, index) =>
        entity({ id: `swent_${index}`, key: `area-${index}`, docDepth: 'stub' })
    )
    mocks.software.listEntities.mockResolvedValue(rows)
    const result = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    expect(result.truncated).toBe(true)
    expect(result.entries).toHaveLength(coverage.DOCS_COVERAGE_ENTITY_LIMIT)
    expect(result.backfillQueue.length).toBeLessThanOrEqual(
      coverage.DOCS_BACKFILL_QUEUE_LIMIT
    )
  })
})

describe('summarizeCoverageForContext', () => {
  it('bounds the context summary to five candidates', async () => {
    const rows = Array.from({ length: 10 }, (_, index) =>
      entity({ id: `swent_${index}`, key: `area-${index}`, docDepth: 'stub' })
    )
    mocks.software.listEntities.mockResolvedValue(rows)
    const full = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    const summary = coverage.summarizeCoverageForContext(full)
    expect(summary.counts.total).toBe(10)
    expect(summary.next).toHaveLength(5)
  })
})
