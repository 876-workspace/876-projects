import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  wiki: {
    retrievePage: vi.fn(),
    retrieveRevision: vi.fn(),
  },
  repository: {
    planContext: vi.fn(),
    associationTitles: vi.fn(),
  },
  associations: { readAssociations: vi.fn() },
  timestamps: { nowUnixSeconds: vi.fn(), toDbUnixSeconds: vi.fn() },
}))

vi.mock('../wiki.service.js', () => mocks.wiki)
vi.mock('../wiki.plans.repository.js', () => mocks.repository)
vi.mock('../wiki.associations.repository.js', () => mocks.associations)
vi.mock('../../../platform/timestamps.js', () => mocks.timestamps)

const service = await import('../wiki.plans.service.js')

const RICH_DOC = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'blk_h1',
      type: 'heading',
      data: { level: 1, content: [{ type: 'text', text: 'Export me' }] },
    },
    {
      id: 'blk_p1',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'Hello' }] },
    },
    {
      id: 'blk_i1',
      type: 'image',
      data: { url: 'https://cdn.example/a.png', alt: 'Logo' },
    },
  ],
}

function page(overrides: Record<string, unknown> = {}) {
  return {
    object: 'projects.wiki-page',
    id: 'wpg_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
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
    createdAt: 1787767200,
    updatedAt: 1787767200,
    ...overrides,
  }
}

function stubFetch(body: Uint8Array, contentType = 'image/png') {
  return async () => ({
    status: 200,
    headers: {
      get: (name: string) =>
        name === 'content-type'
          ? contentType
          : name === 'content-length'
            ? String(body.length)
            : null,
    },
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(body)
        controller.close()
      },
    }),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.timestamps.nowUnixSeconds.mockReturnValue(1700000000)
  mocks.timestamps.toDbUnixSeconds.mockImplementation((value: number) => value)
  mocks.wiki.retrievePage.mockResolvedValue({ data: page(), error: null })
  mocks.repository.planContext.mockResolvedValue({
    metadata: { kind: 'exploration', status: 'draft', summary: 'Explore' },
    pinnedRuns: [],
  })
  mocks.associations.readAssociations.mockResolvedValue([])
  mocks.repository.associationTitles.mockResolvedValue(new Map())
})

describe('exportPlan', () => {
  it('exports the current Markdown revision with identity metadata', async () => {
    const result = await service.exportPlan('org_1', 'prj_1', 'wpg_1')
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      object: 'projects.plan-export',
      format: 'markdown',
      contentType: 'text/markdown; charset=utf-8',
      sourceFormat: 'markdown',
      converterVersion: 'markdown/1',
      title: 'Launch intent',
      body: 'Launch body',
      revisionId: 'wrv_1',
      exportedAt: 1700000000,
    })
  })

  it('exports an exact historical revision', async () => {
    mocks.wiki.retrieveRevision.mockResolvedValue({
      data: {
        id: 'wrv_0',
        pageId: 'wpg_1',
        title: 'Old title',
        body: 'Old body',
        contentFormat: 'markdown',
        content: null,
      },
      error: null,
    })
    const result = await service.exportPlan('org_1', 'prj_1', 'wpg_1', {
      revisionId: 'wrv_0',
    })
    expect(mocks.wiki.retrieveRevision).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'wpg_1',
      'wrv_0'
    )
    expect(result.data).toMatchObject({
      title: 'Old title',
      body: 'Old body',
      revisionId: 'wrv_0',
    })
  })

  it('propagates unknown revision ids', async () => {
    mocks.wiki.retrieveRevision.mockResolvedValue({
      data: null,
      error: { code: 'projects/wiki-revision-not-found', message: 'Gone' },
    })
    const result = await service.exportPlan('org_1', 'prj_1', 'wpg_1', {
      revisionId: 'wrv_nope',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/wiki-revision-not-found')
  })

  it('renders deterministic static html with anchors and no scripts', async () => {
    mocks.wiki.retrievePage.mockResolvedValue({
      data: page({
        contentFormat: 'richdoc',
        content: RICH_DOC,
        currentRevisionId: 'wrv_2',
      }),
      error: null,
    })
    const first = await service.exportPlan('org_1', 'prj_1', 'wpg_1', {
      format: 'static-html',
    })
    const second = await service.exportPlan('org_1', 'prj_1', 'wpg_1', {
      format: 'static-html',
    })
    expect(first.error).toBeNull()
    expect(second.error).toBeNull()
    expect(first.data?.body).toBe(second.data?.body)
    expect(first.data?.body).toContain('href="#rd-blk_h1"')
    expect(first.data?.body).toContain('@media print')
    expect(first.data?.body).not.toContain('<script')
    expect(first.data?.body).not.toContain('<iframe')
    expect(first.data).toMatchObject({
      format: 'static-html',
      contentType: 'text/html; charset=utf-8',
      selfContained: false,
    })
    expect(first.data?.externalRefs).toEqual([
      {
        url: 'https://cdn.example/a.png',
        reason: 'linked remotely in static-html exports',
      },
    ])
  })

  it('reports imageless static html as self-contained', async () => {
    mocks.wiki.retrievePage.mockResolvedValue({
      data: page({ body: '# Hello\n', currentRevisionId: 'wrv_2' }),
      error: null,
    })
    const result = await service.exportPlan('org_1', 'prj_1', 'wpg_1', {
      format: 'static-html',
    })
    expect(result.data).toMatchObject({ selfContained: true })
    expect(result.data?.externalRefs).toBeUndefined()
    expect(result.data?.body).not.toMatch(/<img[^>]+src="http/)
  })

  it('embeds approved images self-contained and discloses the rest', async () => {
    mocks.wiki.retrievePage.mockResolvedValue({
      data: page({
        contentFormat: 'richdoc',
        content: RICH_DOC,
        currentRevisionId: 'wrv_2',
      }),
      error: null,
    })
    const embedded = await service.exportPlan('org_1', 'prj_1', 'wpg_1', {
      format: 'self-contained-html',
      assetHosts: ['cdn.example'],
      fetchImpl: stubFetch(new Uint8Array([1, 2, 3, 4])),
    })
    expect(embedded.data).toMatchObject({
      selfContained: true,
      assetsEmbedded: { count: 1, bytes: 4 },
    })
    expect(embedded.data?.externalRefs).toBeUndefined()
    expect(embedded.data?.body).toContain('src="data:image/png;base64,')
    expect(embedded.data?.body).not.toContain('https://cdn.example/a.png')

    const disclosed = await service.exportPlan('org_1', 'prj_1', 'wpg_1', {
      format: 'self-contained-html',
      assetHosts: [],
      fetchImpl: stubFetch(new Uint8Array([1, 2, 3, 4])),
    })
    expect(disclosed.data).toMatchObject({ selfContained: false })
    expect(disclosed.data?.externalRefs).toEqual([
      {
        url: 'https://cdn.example/a.png',
        reason: 'host is not approved for embedding',
      },
    ])
    expect(disclosed.data?.body).toContain('Image kept remote')
  })

  it('discloses markdown import losses on html exports', async () => {
    mocks.wiki.retrievePage.mockResolvedValue({
      data: page({ body: '---\ntitle: x\n---\n\nBody\n' }),
      error: null,
    })
    const result = await service.exportPlan('org_1', 'prj_1', 'wpg_1', {
      format: 'static-html',
    })
    expect(result.data?.sourceFormat).toBe('markdown')
    expect(
      result.data?.losses?.some((loss) =>
        loss.code.includes('unsupported-block')
      )
    ).toBe(true)
  })

  it('fails visibly on corrupt stored rich content', async () => {
    mocks.wiki.retrievePage.mockResolvedValue({
      data: page({ contentFormat: 'richdoc', content: { bogus: true } }),
      error: null,
    })
    const result = await service.exportPlan('org_1', 'prj_1', 'wpg_1', {
      format: 'static-html',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/internal-error')
  })
})
