import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  pages: { resolvePageRef: vi.fn() },
  repository: {
    publishedRevision: vi.fn().mockResolvedValue({
      publicationBoundary: 'run-completion',
      publicationRevision: null,
      mergeRevision: null,
    }),
    listReaderPages: vi.fn(),
    getPageWithSections: vi.fn(),
    listPageRevisions: vi.fn(),
    searchDocs: vi.fn(),
  },
  catalog: {
    listCatalogEntities: vi.fn(),
    listCatalogPages: vi.fn(),
    loadMenuPages: vi.fn(),
    endpointPlacements: vi.fn(async () => new Map()),
    openApiPageIds: vi.fn(async () => []),
  },
  config: { getProjectConfig: vi.fn() },
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../docs.repository.js', () => mocks.pages)
vi.mock('../docs.reads.repository.js', () => mocks.repository)
vi.mock('../docs.catalog.repository.js', () => mocks.catalog)
vi.mock('../docs.project-config.js', () => mocks.config)
vi.mock('../docs.approval.repository.js', () => ({
  pendingApproval: vi.fn(async () => null),
}))

const reads = await import('../docs.reads.js')

function pageRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'dpg_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    key: 'live/overview',
    title: 'Live overview',
    summary: 'Presence at a glance.',
    entityId: 'swent_1',
    mode: 'overview',
    audience: 'developer',
    visibility: 'internal',
    lifecycle: 'active',
    parentPageId: null,
    navigationOrder: 1,
    publishedRevisionId: 'drv_pub',
    createdAt: 1n,
    updatedAt: 2n,
    ...overrides,
  }
}

function sectionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'dsec_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    pageId: 'dpg_1',
    key: 'overview',
    title: 'Overview',
    order: 1,
    owner: 'authored',
    bodyMarkdown: 'Presence tracks live agents.',
    sourceFingerprint: null,
    verifiedRevision: null,
    verifiedAt: null,
    visibility: 'internal',
    version: 2,
    createdAt: 1n,
    updatedAt: 2n,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({
    id: 'prj_1',
    key: 'demo',
    name: 'Demo',
    description: null,
  })
  mocks.catalog.listCatalogEntities.mockResolvedValue([])
  mocks.catalog.listCatalogPages.mockResolvedValue([])
  mocks.catalog.loadMenuPages.mockImplementation(
    async (_t: string, _p: string, pages: unknown[]) =>
      pages.map((page) => ({ ...(page as object), fields: {}, snapshot: null }))
  )
  mocks.config.getProjectConfig.mockResolvedValue({
    data: { categoryGroups: [] },
    error: null,
  })
})

describe('docs reads', () => {
  it('reads generated statistics fields without requiring a specialized reference renderer', async () => {
    const page = pageRow({
      unitKind: 'metric',
      unitKey: 'metric:apps/api/billing.paid',
    })
    const bodyMarkdown = '```json\n{"key":"paid","unit":"count"}\n```'
    mocks.pages.resolvePageRef.mockResolvedValue({ page })
    mocks.repository.getPageWithSections.mockResolvedValue({
      ...page,
      sections: [
        sectionRow({
          key: 'fields',
          owner: 'generated-schema',
          bodyMarkdown,
          generatedSource: {
            generator: 'statistics',
            rendererKey: null,
            generatorVersion: '1',
            snapshotJson: { fields: { key: 'paid', unit: 'count' } },
            verifiedSha: null,
          },
        }),
      ],
    })
    const result = await reads.retrieveDetail('org_1', 'demo', page.key)
    expect(result.error).toBeNull()
    expect(result.data!.sections[0]).toMatchObject({
      key: 'fields',
      owner: 'generated-schema',
      bodyMarkdown,
    })
    expect(result.data!.sections[0]).not.toHaveProperty('generated')
  })

  it('lists nav pages', async () => {
    mocks.repository.listReaderPages.mockResolvedValue([
      {
        id: 'dpg_1',
        key: 'live/overview',
        title: 'Live overview',
        summary: null,
        mode: 'overview',
        lifecycle: 'active',
        entityId: null,
        parentPageId: null,
        navigationOrder: 1,
      },
    ])
    const result = await reads.listNav('org_1', 'demo')
    expect(result.error).toBeNull()
    expect(result.data).toHaveLength(1)
    expect(result.data![0]).toMatchObject({
      id: 'dpg_1',
      key: 'live/overview',
      mode: 'overview',
    })
  })

  it('exposes unit fields on nav pages and page detail, including unpublished stubs', async () => {
    const stub = pageRow({
      id: 'dpg_stub',
      key: 'unit-abc',
      publishedRevisionId: null,
      unitKind: 'module',
      unitKey: 'module:apps/api/index',
      unitStatus: 'stub',
      sourceAnchors: [{ path: 'apps/api' }, { path: 'apps/api' }, 3],
    })
    mocks.repository.listReaderPages.mockResolvedValue([stub])
    const nav = await reads.listNav('org_1', 'demo')
    expect(nav.data![0]).toMatchObject({
      unitKind: 'module',
      unitKey: 'module:apps/api/index',
      unitStatus: 'stub',
    })
    mocks.pages.resolvePageRef.mockResolvedValue({ page: stub })
    mocks.repository.getPageWithSections.mockResolvedValue({
      ...stub,
      sections: [sectionRow({ pageId: 'dpg_stub' })],
    })
    const detail = await reads.retrieveDetail('org_1', 'demo', 'unit-abc')
    expect(detail.error).toBeNull()
    expect(detail.data!.page).toMatchObject({
      unitStatus: 'stub',
      unitKey: 'module:apps/api/index',
      sourcePaths: ['apps/api'],
    })
    expect(detail.data!.publication?.revision).toBeNull()
  })

  it('retrieves page detail with sections and breadcrumb parents', async () => {
    const child = pageRow({
      id: 'dpg_2',
      key: 'live/presence',
      parentPageId: 'dpg_1',
    })
    const parent = pageRow()
    mocks.pages.resolvePageRef.mockImplementation(
      async (_t: string, _p: string, ref: string) => {
        if (ref === 'live/presence' || ref === 'dpg_2') return { page: child }
        if (ref === 'dpg_1') return { page: parent }
        return null
      }
    )
    mocks.repository.getPageWithSections.mockImplementation(
      async (_t: string, _p: string, id: string) =>
        id === parent.id
          ? { ...parent, sections: [] }
          : { ...child, sections: [sectionRow({ pageId: 'dpg_2' })] }
    )
    const result = await reads.retrieveDetail('org_1', 'demo', 'live/presence')
    expect(result.error).toBeNull()
    expect(result.data!.object).toBe('projects.docs-page-detail')
    expect(result.data!.page.id).toBe('dpg_2')
    expect(result.data!.sections.map((s) => s.id)).toEqual(['dsec_1'])
    expect(result.data!.sections[0]!.createdAt).toBe(1)
    expect(result.data!.parents.map((p) => p.id)).toEqual(['dpg_1'])
  })

  it('returns page-not-found for unknown refs', async () => {
    mocks.pages.resolvePageRef.mockResolvedValue(null)
    const result = await reads.retrieveDetail('org_1', 'demo', 'missing')
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/docs-page-not-found' })
  })

  it('lists revisions newest-first', async () => {
    mocks.pages.resolvePageRef.mockResolvedValue({
      page: pageRow(),
    })
    mocks.repository.listPageRevisions.mockResolvedValue([
      {
        id: 'drv_2',
        tenantId: 'ten_1',
        projectId: 'prj_1',
        pageId: 'dpg_1',
        state: 'published',
        runId: 'run_1',
        executionId: 'exe_1',
        branch: null,
        pullRequestUrl: null,
        baseRevision: null,
        headRevision: null,
        mergeRevision: 'sha9',
        draftedByKind: 'execution',
        draftedById: 'exe_1',
        createdAt: 9n,
        publishedAt: 10n,
      },
    ])
    const result = await reads.listRevisions('org_1', 'demo', 'dpg_1', 25)
    expect(result.error).toBeNull()
    expect(result.data).toHaveLength(1)
    expect(result.data![0]).toMatchObject({
      object: 'projects.docs-revision',
      id: 'drv_2',
      state: 'published',
      publishedAt: 10,
    })
    expect(mocks.repository.listPageRevisions).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'dpg_1',
      25
    )
  })

  it('ranks title matches above section matches in search', async () => {
    mocks.repository.searchDocs.mockResolvedValue({
      pages: [
        {
          id: 'dpg_1',
          key: 'live/overview',
          title: 'Live overview',
          summary: null,
        },
      ],
      aliasPages: [],
      entityPages: [],
      sourcePages: [],
      sections: [
        {
          id: 'dsec_9',
          key: 'recovery',
          title: 'Recovery',
          page: { id: 'dpg_2', key: 'live/recovery', title: 'Live recovery' },
        },
      ],
    })
    const result = await reads.search('org_1', 'demo', 'live')
    expect(result.error).toBeNull()
    expect(result.data!.object).toBe('projects.docs-search-results')
    expect(result.data!.items.map((i) => i.match)).toEqual([
      'title',
      'section-body',
    ])
    expect(result.data!.items[1]).toMatchObject({
      pageKey: 'live/recovery',
      sectionKey: 'recovery',
    })
  })

  it('maps alias, entity and source matches to broad page matches', async () => {
    mocks.repository.searchDocs.mockResolvedValue({
      pages: [
        {
          id: 'dpg_1',
          key: 'live/overview',
          title: 'Live overview',
          summary: null,
        },
      ],
      aliasPages: [
        {
          id: 'dpg_2',
          key: 'runbooks/deploy',
          title: 'Deploy guide',
          summary: null,
        },
      ],
      entityPages: [
        {
          id: 'dpg_3',
          key: 'live/observer',
          title: 'Observer guide',
          summary: null,
        },
      ],
      sourcePages: [
        {
          id: 'dpg_4',
          key: 'live/tracker',
          title: 'Tracker guide',
          summary: null,
        },
      ],
      sections: [
        {
          id: 'dsec_9',
          key: 'recovery',
          title: 'Recovery',
          page: { id: 'dpg_5', key: 'live/recovery', title: 'Live recovery' },
        },
      ],
    })
    const result = await reads.search('org_1', 'demo', 'live')
    expect(result.error).toBeNull()
    expect(result.data!.items.map((i) => i.match)).toEqual([
      'title',
      'summary',
      'summary',
      'summary',
      'section-body',
    ])
    expect(result.data!.items.map((i) => i.pageId)).toEqual([
      'dpg_1',
      'dpg_2',
      'dpg_3',
      'dpg_4',
      'dpg_5',
    ])
    expect(result.data!.items[1]).toMatchObject({
      sectionId: null,
      sectionKey: null,
      sectionTitle: null,
    })
  })

  it('returns page-not-found when the page has no published revision', async () => {
    mocks.pages.resolvePageRef.mockResolvedValue({
      page: pageRow({ publishedRevisionId: null }),
    })
    mocks.repository.getPageWithSections.mockResolvedValue(null)
    const result = await reads.retrieveDetail('org_1', 'demo', 'live/overview')
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/docs-page-not-found' })
  })

  it('stops breadcrumbs at an unpublished parent', async () => {
    const child = pageRow({
      id: 'dpg_2',
      key: 'live/presence',
      parentPageId: 'dpg_1',
    })
    const parent = pageRow({ publishedRevisionId: null })
    mocks.pages.resolvePageRef.mockImplementation(
      async (_t: string, _p: string, ref: string) => {
        if (ref === 'live/presence' || ref === 'dpg_2') return { page: child }
        if (ref === 'dpg_1') return { page: parent }
        return null
      }
    )
    mocks.repository.getPageWithSections.mockImplementation(
      async (_t: string, _p: string, id: string) =>
        id === parent.id ? null : { ...child, sections: [] }
    )
    const result = await reads.retrieveDetail('org_1', 'demo', 'live/presence')
    expect(result.error).toBeNull()
    expect(result.data!.parents).toEqual([])
  })
})

describe('docs catalog reads', () => {
  const entities = [
    {
      id: 'ent_root',
      key: 'root',
      name: 'Root',
      kind: 'application',
      parentEntityId: null,
      summary: null,
    },
    {
      id: 'ent_api',
      key: 'projects-api',
      name: 'Projects API',
      kind: 'service',
      parentEntityId: 'ent_root',
      summary: 'The HTTP API.',
    },
    {
      id: 'ent_cli',
      key: 'cli',
      name: 'CLI',
      kind: 'application',
      parentEntityId: 'ent_root',
      summary: null,
    },
  ]
  const endpoint = {
    id: 'dpg_ep',
    key: 'unit-ep',
    title: 'List issues',
    summary: null,
    entityId: 'ent_api',
    unitKind: 'endpoint',
    parentPageId: null,
    navigationOrder: null,
    generator: null,
  }

  it('places a page in the detail the way the catalog counts it', async () => {
    mocks.catalog.listCatalogEntities.mockResolvedValue(entities)
    mocks.catalog.listCatalogPages.mockResolvedValue([endpoint])
    const row = pageRow({
      id: 'dpg_ep',
      key: 'unit-ep',
      entityId: 'ent_api',
      unitKind: 'endpoint',
    })
    mocks.pages.resolvePageRef.mockResolvedValue({ page: row })
    mocks.repository.getPageWithSections.mockResolvedValue({
      ...row,
      sections: [],
    })
    const detail = await reads.retrieveDetail('org_1', 'demo', 'unit-ep')
    const catalog = await reads.readCatalog('org_1', 'demo')
    expect(detail.data?.placement).toEqual({
      product: {
        entityId: 'ent_api',
        key: 'projects-api',
        name: 'Projects API',
      },
      set: { key: 'api-reference', label: 'API reference', reference: true },
    })
    const product = catalog.data?.products.find(
      (entry) => entry.key === detail.data?.placement?.product?.key
    )
    expect(product?.sets).toEqual([
      {
        key: 'api-reference',
        label: 'API reference',
        pageCount: 1,
        reference: true,
      },
    ])
    expect(catalog.data).toMatchObject({
      object: 'projects.docs-catalog',
      project: { id: 'prj_1', key: 'demo', name: 'Demo', description: null },
    })
  })

  it('places a page by the generator of its generated section', async () => {
    mocks.catalog.listCatalogEntities.mockResolvedValue(entities)
    const row = pageRow({ entityId: 'ent_cli', unitKind: null })
    mocks.pages.resolvePageRef.mockResolvedValue({ page: row })
    mocks.repository.getPageWithSections.mockResolvedValue({
      ...row,
      sections: [
        sectionRow({
          owner: 'generated-openapi',
          generatedSource: null,
        }),
      ],
    })
    const detail = await reads.retrieveDetail('org_1', 'demo', 'live/overview')
    expect(detail.data?.placement).toMatchObject({
      product: { key: 'cli' },
      set: { key: 'api-reference' },
    })
  })

  it('reads the menu of a product set and of the Project guides', async () => {
    mocks.catalog.listCatalogEntities.mockResolvedValue(entities)
    mocks.catalog.listCatalogPages.mockResolvedValue([
      endpoint,
      {
        ...endpoint,
        id: 'dpg_g',
        key: 'guide',
        unitKind: null,
        entityId: null,
      },
    ])
    const product = await reads.readSetMenu(
      'org_1',
      'demo',
      'api-reference',
      'projects-api'
    )
    expect(product.data?.product).toMatchObject({ key: 'projects-api' })
    expect(
      product.data?.groups.flatMap((group) => group.items.map((i) => i.pageKey))
    ).toEqual(['unit-ep'])
    const guides = await reads.readSetMenu('org_1', 'demo', 'guides', null)
    expect(guides.data?.product).toBeNull()
    expect(
      guides.data?.groups.flatMap((group) => group.items.map((i) => i.pageKey))
    ).toEqual(['guide'])
    expect(mocks.config.getProjectConfig).toHaveBeenCalledOnce()
  })

  it('answers not-found for an unknown product or doc set', async () => {
    mocks.catalog.listCatalogEntities.mockResolvedValue(entities)
    const noProduct = await reads.readSetMenu('org_1', 'demo', 'guides', 'nope')
    expect(noProduct.error?.code).toBe('projects/not-found')
    const noSet = await reads.readSetMenu('org_1', 'demo', 'wiki', null)
    expect(noSet.error?.code).toBe('projects/not-found')
  })

  it('reports a missing project', async () => {
    mocks.projects.resolveProject.mockResolvedValue(null)
    expect((await reads.readCatalog('org_1', 'nope')).error?.code).toBe(
      'projects/project-not-found'
    )
  })
})
