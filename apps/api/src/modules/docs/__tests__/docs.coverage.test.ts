import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  software: { listEntities: vi.fn(), countEntitiesByKind: vi.fn() },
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
  gaps: { computeDocsGaps: vi.fn() },
  policy: {
    resolveDocsPolicy: vi.fn(async () => ({ depth: 'standard' })),
  },
}))

vi.mock('../../software/index.js', () => mocks.software)
vi.mock('../docs.context.repository.js', () => mocks.context)
vi.mock('../docs.reconcile.repository.js', () => mocks.reconcile)
vi.mock('../docs.resolver.repository.js', () => mocks.resolver)
vi.mock('../docs.gaps.js', () => mocks.gaps)
vi.mock('../docs.policy.js', () => mocks.policy)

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
  mocks.software.countEntitiesByKind.mockResolvedValue({})
  mocks.context.listPagesByEntityIds.mockResolvedValue([])
  mocks.context.listCoveredPages.mockResolvedValue([])
  mocks.context.countUnboundPages.mockResolvedValue(0)
  mocks.reconcile.countOpenObligationsByEntity.mockResolvedValue(new Map())
  mocks.reconcile.listOpenProjectObligations.mockResolvedValue([])
  mocks.resolver.listEntityFreshness.mockResolvedValue(new Map())
  mocks.gaps.computeDocsGaps.mockResolvedValue({
    depth: 'standard',
    totals: { missing: 0, stub: 0, stale: 0, incomplete: 0, ok: 0 },
    unbound: [],
    gaps: [],
    hasMore: false,
    nextCursor: null,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  setup()
})

describe('getProjectDocsCoverage', () => {
  it('counts an entity with a stale unit in the stale bucket', async () => {
    mocks.software.listEntities.mockResolvedValue([
      entity({ docDepth: 'documented' }),
    ])
    mocks.context.listPagesByEntityIds.mockResolvedValue([
      page({ unitStatus: 'stale', publishedRevisionId: 'rev' }),
    ])
    const result = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    expect(result.counts['possibly-stale']).toBe(1)
    expect(result.counts.documented).toBe(0)
  })
  it('resolves an empty catalog to zero coverage', async () => {
    const result = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    expect(result).toEqual({
      object: 'projects.docs-coverage',
      unboundPages: 0,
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
      byKind: {},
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

  it('orders the backfill queue by severity and open-obligation pressure without domain bias', async () => {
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
    mocks.gaps.computeDocsGaps.mockImplementation(
      async ({ entityId }: { entityId?: string }) => ({
        depth: 'standard',
        totals: {
          missing:
            entityId === 'swent_run' ? 5 : entityId === 'swent_live' ? 2 : 0,
          stub: 0,
          stale: 0,
          incomplete: 0,
          ok: 0,
        },
        unbound: [],
        gaps: [],
        hasMore: false,
        nextCursor: null,
      })
    )
    const result = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    // needs-review first; higher open-obligation pressure outranks "live" naming;
    // documented entities never queue.
    expect(result.backfillQueue.map((entry) => entry.entityId)).toEqual([
      'swent_stale',
      'swent_run',
      'swent_live',
      'swent_docs',
    ])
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

  it('counts entities by kind and shows which kinds were cut off', async () => {
    const rows = [
      ...Array.from(
        { length: coverage.DOCS_COVERAGE_ENTITY_LIMIT - 1 },
        (_, index) =>
          entity({
            id: `swent_m${index}`,
            key: `endpoint:apps/api/GET /v1/${String(index).padStart(3, '0')}`,
            kind: 'api-endpoint',
          })
      ),
      entity({ id: 'swent_e', key: 'error:sdk/not-found', kind: 'error' }),
      entity({ id: 'swent_x', key: 'error:sdk/zz', kind: 'error' }),
    ]
    mocks.software.listEntities.mockResolvedValue(rows)
    mocks.software.countEntitiesByKind.mockResolvedValue({
      'api-endpoint': 499,
      error: 40,
      'sdk-method': 120,
    })
    const result = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    expect(result.truncated).toBe(true)
    expect(result.byKind).toEqual({
      'api-endpoint': { total: 499, listed: 499 },
      error: { total: 40, listed: 1 },
      'sdk-method': { total: 120, listed: 0 },
    })
  })

  it('leaves removed contracts out of coverage', async () => {
    mocks.software.listEntities.mockResolvedValue([
      entity({ id: 'swent_live', kind: 'sdk-method', lifecycle: 'active' }),
      entity({ id: 'swent_gone', kind: 'sdk-method', lifecycle: 'removed' }),
    ])
    mocks.software.countEntitiesByKind.mockResolvedValue({ 'sdk-method': 1 })
    const result = await coverage.getProjectDocsCoverage('ten_1', 'prj_1')
    expect(result.entries.map((entry) => entry.entityId)).toEqual([
      'swent_live',
    ])
    expect(result.byKind).toEqual({ 'sdk-method': { total: 1, listed: 1 } })
  })
})
