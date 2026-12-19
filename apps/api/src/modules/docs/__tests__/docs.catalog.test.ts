import { describe, expect, it } from 'vitest'
import {
  apiOperation,
  apiResourceFromPath,
  buildCatalog,
  buildSetMenu,
  createPlacer,
  generatorForSections,
  parseFieldsMarkdown,
  selectPlacedPages,
  type CatalogEntity,
  type CatalogMenuPage,
  type CatalogPage,
} from '../docs.catalog.js'
import {
  article,
  endpointOperations,
  endpointPlacement,
  operationKey,
  passesTitleRules,
  singular,
} from '../docs.catalog-labels.js'

const PROJECT = {
  id: 'prj_1',
  key: 'PROJ',
  name: 'Projects',
  description: null,
}

function entity(
  id: string,
  kind: string,
  parentEntityId: string | null,
  overrides: Partial<CatalogEntity> = {}
): CatalogEntity {
  return {
    id,
    key: id,
    name: id,
    kind,
    parentEntityId,
    summary: null,
    ...overrides,
  }
}

function page(
  id: string,
  overrides: Partial<CatalogMenuPage> = {}
): CatalogMenuPage {
  return {
    id,
    key: id,
    title: id,
    summary: null,
    entityId: null,
    unitKind: null,
    generator: null,
    parentPageId: null,
    navigationOrder: null,
    fields: {},
    snapshot: null,
    ...overrides,
  }
}

const ENTITIES: CatalogEntity[] = [
  entity('projects-community', 'application', null, { name: 'Projects' }),
  entity('projects-api', 'service', 'projects-community', {
    name: 'Projects API',
    summary: 'The HTTP API.',
  }),
  entity('mcp-server', 'application', 'projects-community', {
    name: 'MCP server',
  }),
  entity('projects-sdk', 'package', 'projects-community', {
    name: 'Projects SDK',
  }),
  entity('mcp-tools-area', 'area', 'mcp-server'),
  entity('mcp-tool-x', 'module', 'mcp-tools-area'),
  entity('self-hosting', 'area', 'projects-community'),
]

describe('products and placement', () => {
  it('finds three products under the anchor and places pages by entity', () => {
    const pages = [
      page('deep', { entityId: 'mcp-tool-x', unitKind: 'module' }),
      page('anchor-page', {
        entityId: 'projects-community',
        unitKind: 'concept',
      }),
      page('no-entity', { unitKind: 'concept' }),
      page('area-page', { entityId: 'self-hosting', unitKind: 'how-to' }),
    ]
    const placer = createPlacer(ENTITIES)
    expect(placer.products.map((product) => product.entity.id)).toEqual([
      'mcp-server',
      'projects-api',
      'projects-sdk',
    ])
    expect(placer.place(pages[0]!)).toMatchObject({
      product: { id: 'mcp-server' },
      setKey: 'internals',
    })
    for (const project of pages.slice(1))
      expect(placer.place(project).product).toBeNull()
    const catalog = buildCatalog({
      project: PROJECT,
      entities: ENTITIES,
      pages,
    })
    expect(catalog.products.map((product) => product.key)).toEqual([
      'mcp-server',
      'projects-api',
      'projects-sdk',
    ])
    expect(catalog.products[0]?.sets).toEqual([
      {
        key: 'internals',
        label: 'For maintainers',
        pageCount: 1,
        reference: false,
      },
    ])
    expect(catalog.products[1]).toMatchObject({
      kind: 'service',
      summary: 'The HTTP API.',
      sets: [],
    })
    expect(catalog.projectSets).toEqual([
      { key: 'guides', label: 'Guides', pageCount: 1, reference: false },
      {
        key: 'knowledge-base',
        label: 'Knowledge base',
        pageCount: 2,
        reference: false,
      },
    ])
  })

  it('counts no page the caller left out, so stubs and archived pages are absent', () => {
    // The repository selects only reader-visible pages; the catalog counts what it is given.
    const visible = [
      page('feature', { entityId: 'projects-api', unitKind: 'feature' }),
    ]
    const catalog = buildCatalog({
      project: PROJECT,
      entities: ENTITIES,
      pages: visible,
    })
    expect(catalog.products[1]?.sets).toEqual([
      {
        key: 'knowledge-base',
        label: 'Knowledge base',
        pageCount: 1,
        reference: false,
      },
    ])
  })

  it('makes the root the one product of a Project with no products under it', () => {
    const entities = [entity('root', 'application', null, { name: 'Root' })]
    const pages = [page('p', { entityId: 'root', unitKind: 'feature' })]
    const catalog = buildCatalog({ project: PROJECT, entities, pages })
    expect(catalog.products).toHaveLength(1)
    expect(catalog.products[0]).toMatchObject({
      key: 'root',
      kind: 'application',
    })
    expect(catalog.products[0]?.sets[0]?.pageCount).toBe(1)
    expect(catalog.projectSets).toEqual([])
  })

  it('keeps a page with a link to another product in its own placement', () => {
    // DocsPageLink rows are not placement inputs: only the entity and kind are.
    const placer = createPlacer(ENTITIES)
    const linked = page('linked', {
      entityId: 'projects-sdk',
      unitKind: 'concept',
    })
    expect(placer.place(linked).product?.id).toBe('projects-sdk')
  })

  it('stops walking at a parent cycle', () => {
    const entities = [entity('a', 'module', 'b'), entity('b', 'module', 'a')]
    const placer = createPlacer(entities)
    expect(placer.place(page('p', { entityId: 'a' })).product).toBeNull()
  })

  it('gives a product with a feature and an endpoint the sets knowledge-base then api-reference', () => {
    const pages = [
      page('e', { entityId: 'projects-api', unitKind: 'endpoint' }),
      page('f', { entityId: 'projects-api', unitKind: 'feature' }),
    ]
    const catalog = buildCatalog({
      project: PROJECT,
      entities: ENTITIES,
      pages,
    })
    expect(catalog.products[1]?.sets.map((set) => set.key)).toEqual([
      'knowledge-base',
      'api-reference',
    ])
    expect(catalog.products[1]?.sets[1]?.reference).toBe(true)
  })

  it('places a generated page by its generator and an unknown kind in guides', () => {
    const placer = createPlacer(ENTITIES)
    expect(
      placer.place(
        page('g', {
          entityId: 'projects-api',
          unitKind: null,
          generator: 'openapi',
        })
      ).setKey
    ).toBe('api-reference')
    expect(placer.place(page('x', { unitKind: 'not-a-kind' })).setKey).toBe(
      'guides'
    )
  })

  it('chooses overview pages by navigation order then key', () => {
    const pages = [
      page('z-overview', {
        entityId: 'mcp-tools-area',
        unitKind: 'overview',
        navigationOrder: 2,
      }),
      page('b-overview', {
        entityId: 'mcp-server',
        unitKind: 'overview',
        navigationOrder: 1,
      }),
      page('a-overview', {
        entityId: 'projects-community',
        unitKind: 'overview',
      }),
    ]
    const catalog = buildCatalog({
      project: PROJECT,
      entities: ENTITIES,
      pages,
    })
    expect(catalog.products[0]?.overviewPageKey).toBe('b-overview')
    expect(catalog.projectOverviewPageKey).toBe('a-overview')
    const home = buildCatalog({
      project: PROJECT,
      entities: ENTITIES,
      pages: [page('docs-home')],
    })
    expect(home.projectOverviewPageKey).toBe('docs-home')
    expect(
      buildCatalog({ project: PROJECT, entities: ENTITIES, pages: [] })
        .projectOverviewPageKey
    ).toBeNull()
  })
})

describe('generator of a page', () => {
  it('prefers the stored renderer and only trusts unambiguous owners', () => {
    expect(
      generatorForSections([
        {
          owner: 'generated-schema',
          generatedSource: { rendererKey: 'config' },
        },
      ])
    ).toBe('config')
    expect(generatorForSections([{ owner: 'hybrid' }])).toBe('error-catalog')
    expect(generatorForSections([{ owner: 'generated-openapi' }])).toBe(
      'openapi'
    )
    expect(
      generatorForSections([
        {
          owner: 'generated-schema',
          generatedSource: { rendererKey: null },
        },
      ])
    ).toBeNull()
    expect(generatorForSections([])).toBeNull()
  })
})

describe('api paths', () => {
  it.each([
    ['/v1/organizations/{organizationId}/issues', 'Issues'],
    [
      '/v1/organizations/{organizationId}/projects/{projectId}/docs/pages',
      'Docs',
    ],
    ['/v1/organizations/{organizationId}/issues/{issueId}', 'Issues'],
    ['/v1/integration/time-entries', 'Time Entries'],
    ['/v1/integration/projects/{projectId}', 'Projects'],
    ['/v1/integration/exports/work-items.csv', 'Exports'],
  ])('groups %s under %s', (path, title) =>
    expect(apiResourceFromPath(path)?.title).toBe(title)
  )
  it('has no resource for an empty or parameter-only path', () => {
    expect(apiResourceFromPath(null)).toBeNull()
    expect(apiResourceFromPath('/v1/{id}')).toBeNull()
  })
  it.each([
    ['POST', '/x/issues', 'create'],
    ['GET', '/x/issues/{issueId}', 'retrieve'],
    ['PATCH', '/x/issues/{issueId}', 'update'],
    ['PUT', '/x/issues/{issueId}', 'update'],
    ['GET', '/x/issues', 'list'],
    ['GET', '/x/issues/search', 'search'],
    ['DELETE', '/x/issues/{issueId}', 'delete'],
    ['POST', '/x/issues/{issueId}', null],
    [null, '/x', null],
  ])('names %s %s as %s', (method, path, operation) =>
    expect(apiOperation(method, path)).toBe(operation)
  )
})

describe('fields', () => {
  it('parses fenced and bare JSON objects and never throws', () => {
    expect(parseFieldsMarkdown('```json\n{"path":"/a"}\n```')).toEqual({
      path: '/a',
    })
    expect(parseFieldsMarkdown('{"a":1}')).toEqual({ a: 1 })
    expect(parseFieldsMarkdown('```json\n{oops\n```')).toEqual({})
    expect(parseFieldsMarkdown('[1]')).toEqual({})
    expect(parseFieldsMarkdown(null)).toEqual({})
  })
})

function menu(
  setKey: Parameters<typeof buildSetMenu>[0]['setKey'],
  pages: CatalogMenuPage[],
  options: { productId?: string | null; categoryGroups?: string[] } = {}
) {
  const entities = ENTITIES
  const placer = createPlacer(entities)
  const productId =
    options.productId === undefined ? 'projects-api' : options.productId
  const product = productId ? (placer.byId.get(productId) ?? null) : null
  return buildSetMenu({
    entities,
    product,
    setKey,
    pages: selectPlacedPages(placer, pages, productId, setKey),
    categoryGroups: options.categoryGroups ?? [],
  })
}

const endpoint = (
  id: string,
  method: string,
  path: string,
  under = 'projects-api'
) =>
  page(id, {
    title: `${method} ${path}`,
    entityId: under,
    unitKind: 'endpoint',
    fields: { method, path },
  })

describe('api reference menu', () => {
  it('orders a resource as object, create, retrieve, update, delete, list', () => {
    const base = '/v1/organizations/{organizationId}'
    const pages = [
      endpoint('del', 'DELETE', `${base}/issues/{issueId}`),
      endpoint('list', 'GET', `${base}/issues`),
      endpoint('update', 'PATCH', `${base}/issues/{issueId}`),
      endpoint('get', 'GET', `${base}/issues/{issueId}`),
      endpoint('create', 'POST', `${base}/issues`),
      page('model', {
        title: 'Issue',
        entityId: 'projects-api',
        unitKind: 'data-model',
      }),
    ]
    const result = menu('api-reference', pages)
    expect(result.product).toMatchObject({ key: 'projects-api' })
    expect(result.set).toEqual({
      key: 'api-reference',
      label: 'API reference',
      reference: true,
    })
    const groups = result.groups.map((group) => group.title)
    expect(groups).toEqual(['Issues', 'General'])
    const issues = result.groups.find((group) => group.title === 'Issues')
    expect(issues?.items.map((entry) => entry.pageKey)).toEqual([
      'create',
      'get',
      'update',
      'del',
      'list',
    ])
    expect(issues?.items.map((entry) => entry.operation)).toEqual([
      'create',
      'retrieve',
      'update',
      'delete',
      'list',
    ])
    const general = result.groups.find((group) => group.title === 'General')
    expect(general?.items[0]).toMatchObject({
      pageKey: 'model',
      operation: 'object',
    })
  })

  it('groups pages under the api-resource above them, with the object first', () => {
    const entities = [
      ...ENTITIES,
      entity('issues-resource', 'api-resource', 'projects-api', {
        name: 'Issues',
      }),
      entity('issue-model', 'module', 'issues-resource'),
    ]
    const placer = createPlacer(entities)
    const result = buildSetMenu({
      entities,
      product: placer.byId.get('projects-api') ?? null,
      setKey: 'api-reference',
      pages: [
        endpoint('list', 'GET', '/v1/x/issues', 'issue-model'),
        endpoint('create', 'POST', '/v1/x/issues', 'issue-model'),
        page('model', {
          title: 'Issue',
          entityId: 'issue-model',
          unitKind: 'data-model',
        }),
      ],
      categoryGroups: [],
    })
    expect(result.groups).toHaveLength(1)
    expect(result.groups[0]).toMatchObject({ key: 'issues', title: 'Issues' })
    expect(result.groups[0]?.items.map((entry) => entry.operation)).toEqual([
      'object',
      'create',
      'list',
    ])
  })

  it('lists one item per operation of a generated openapi page with its operation id as anchor', () => {
    const generated = page('api/reference', {
      title: 'HTTP API',
      entityId: 'projects-api',
      generator: 'openapi',
      snapshot: {
        openapi: [
          {
            operationId: 'integration.listGoals',
            method: 'get',
            path: '/v1/integration/goals',
            summary: 'List goals.',
          },
          {
            operationId: 'integration.createGoal',
            method: 'post',
            path: '/v1/integration/goals',
            summary: null,
          },
          {
            operationId: 'integration.getGoal',
            method: 'get',
            path: '/v1/integration/goals/{goalId}',
            summary: 'Get a goal.',
          },
        ],
      },
    })
    const result = menu('api-reference', [generated])
    const [basics, goals] = result.groups
    expect(basics).toMatchObject({ key: 'basics', title: 'Basics' })
    expect(basics?.items.map((entry) => [entry.title, entry.anchor])).toEqual([
      ['Introduction', 'introduction'],
      ['Authentication', 'authentication'],
    ])
    expect(goals?.title).toBe('Goals')
    expect(goals?.items.map((entry) => entry.anchor)).toEqual([
      'integration.createGoal',
      'integration.getGoal',
      'integration.listGoals',
    ])
    expect(goals?.items.map((entry) => entry.title)).toEqual([
      'POST /v1/integration/goals',
      'Get a goal.',
      'List goals.',
    ])
    expect(goals?.items.map((entry) => entry.method)).toEqual([
      'POST',
      'GET',
      'GET',
    ])
    expect(
      goals?.items.every((entry) => entry.pageId === 'api/reference')
    ).toBe(true)
  })

  it('lists the error codes in the error reference, not the API reference', () => {
    const openapi = page('api/reference', {
      entityId: 'projects-api',
      generator: 'openapi',
      snapshot: {
        openapi: [
          {
            operationId: 'a',
            method: 'get',
            path: '/v1/integration/goals',
            summary: null,
          },
        ],
      },
    })
    const errors = page('api/errors', {
      title: 'Errors',
      entityId: 'projects-api',
      generator: 'error-catalog',
      snapshot: {
        errors: [
          { code: 'projects/not-found', message: 'Not found.' },
          { code: 'projects/forbidden', message: null },
        ],
      },
    })
    const loose = endpoint('loose', 'GET', '/v1/{id}')
    const result = menu('api-reference', [errors, loose, openapi])
    // D06: an operation with no reader label (`GET /v1/{id}`) goes to
    // Other operations, flagged for review. The error catalog is its own
    // publication (D02), so the API reference menu leaves it out.
    expect(result.groups.map((group) => group.title)).toEqual([
      'Basics',
      'Goals',
      'Other operations',
    ])
    const catalog = menu('error-reference', [errors, loose, openapi])
    expect(
      catalog.groups.flatMap((group) =>
        group.items.map((entry) => entry.anchor)
      )
    ).toEqual(
      expect.arrayContaining(['projects/forbidden', 'projects/not-found'])
    )
  })

  it('shows no Basics without a generated openapi page', () => {
    expect(
      menu('api-reference', [
        endpoint('x', 'GET', '/v1/organizations/{organizationId}/things'),
      ]).groups.map((group) => group.key)
    ).toEqual(['things'])
  })

  it('falls back to one item when a generated snapshot is missing', () => {
    const result = menu('api-reference', [
      page('api/reference', {
        title: 'HTTP API',
        entityId: 'projects-api',
        generator: 'openapi',
      }),
    ])
    expect(result.groups.map((group) => group.title)).toEqual([
      'Basics',
      'General',
    ])
    expect(result.groups[1]?.items[0]?.anchor).toBeNull()
  })
})

describe('sdk reference menu', () => {
  it('groups methods under their resource as object, create, list', () => {
    const resource = page('sdk-issue', {
      title: 'Issue',
      entityId: 'sdk-issue-entity',
      unitKind: 'sdk-resource',
      fields: { name: 'Issue' },
    })
    const entities = [
      ...ENTITIES,
      entity('sdk-issue-entity', 'api-resource', 'projects-sdk'),
    ]
    const placer = createPlacer(entities)
    const result = buildSetMenu({
      entities,
      product: placer.byId.get('projects-sdk') ?? null,
      setKey: 'sdk-reference',
      pages: [
        page('list', {
          title: 'issues.list',
          entityId: 'sdk-issue-entity',
          unitKind: 'sdk-method',
          unitKey: 'sdk-method:sdk/issues.list',
          fields: { resource: 'issues' },
        }),
        page('create', {
          title: 'issues.create',
          entityId: 'sdk-issue-entity',
          unitKind: 'sdk-method',
          unitKey: 'sdk-method:sdk/issues.create',
        }),
        resource,
      ],
      categoryGroups: [],
    })
    expect(result.groups).toHaveLength(1)
    expect(result.groups[0]?.title).toBe('Issue')
    expect(result.groups[0]?.items.map((entry) => entry.operation)).toEqual([
      'object',
      'create',
      'list',
    ])
  })

  it('groups a method with no resource page by its resource field and counts get as retrieve', () => {
    const result = menu(
      'sdk-reference',
      [
        page('get', {
          title: 'issues.get',
          entityId: 'projects-sdk',
          unitKind: 'sdk-method',
          fields: { resource: 'Issue' },
        }),
        page('other', {
          title: 'Something',
          entityId: 'projects-sdk',
          unitKind: 'symbol',
        }),
      ],
      { productId: 'projects-sdk' }
    )
    expect(result.groups.map((group) => group.title)).toEqual([
      'Issue',
      'General',
    ])
    expect(result.groups[0]?.items[0]?.operation).toBe('retrieve')
  })
})

describe('other menus', () => {
  it('groups cli commands by the first word after the program', () => {
    const result = menu(
      'cli-reference',
      [
        page('a', {
          entityId: 'projects-api',
          unitKind: 'cli-command',
          fields: { usage: 'eight76 delegate --brief x' },
        }),
        page('b', { entityId: 'projects-api', unitKind: 'cli-command' }),
      ],
      {}
    )
    expect(result.groups.map((group) => group.title)).toEqual([
      'delegate',
      'General',
    ])
  })

  it('groups by area, owner and subsystem with General last', () => {
    const entities = [
      ...ENTITIES,
      entity('billing', 'area', 'projects-api', { name: 'Billing' }),
      entity('engine', 'subsystem', 'projects-api', { name: 'Engine' }),
    ]
    const placer = createPlacer(entities)
    const run = (
      setKey: Parameters<typeof buildSetMenu>[0]['setKey'],
      pages: CatalogMenuPage[]
    ) =>
      buildSetMenu({
        entities,
        product: placer.byId.get('projects-api') ?? null,
        setKey,
        pages,
        categoryGroups: [],
      })
    expect(
      run('knowledge-base', [
        page('a', { entityId: 'projects-api', unitKind: 'feature' }),
        page('b', { entityId: 'billing', unitKind: 'feature' }),
      ]).groups.map((group) => group.title)
    ).toEqual(['Billing', 'General'])
    expect(
      run('internals', [
        page('c', { entityId: 'engine', unitKind: 'module' }),
        page('d', { entityId: 'projects-api', unitKind: 'job' }),
      ]).groups.map((group) => group.title)
    ).toEqual(['Engine', 'General'])
    expect(
      run('metrics', [
        page('e', {
          entityId: 'projects-api',
          unitKind: 'metric',
          fields: { owner: 'Growth' },
        }),
      ]).groups.map((group) => group.title)
    ).toEqual(['Growth'])
    expect(
      run('overview', [
        page('f', { entityId: 'projects-api', unitKind: 'overview' }),
      ]).groups.map((group) => [group.key, group.title])
    ).toEqual([['overview', 'Overview']])
  })

  it('returns an empty menu for a set with no pages', () => {
    expect(menu('changelog', []).groups).toEqual([])
  })

  it('groups mcp-tool-registry tools by the title-cased first underscore segment with anchored items', () => {
    const generated = page('api/mcp-tools', {
      title: 'MCP tools',
      entityId: 'projects-api',
      generator: 'mcp-tool-registry',
      snapshot: {
        mcpTools: [
          { name: 'issue_create', description: 'Create an issue.' },
          { name: 'docs_check', description: 'Check docs requirements.' },
          { name: 'docs_write', description: 'Write docs units.' },
        ],
      },
    })
    const result = menu('mcp-tools', [generated])
    expect(result.groups.map((g) => [g.key, g.title])).toEqual([
      ['docs', 'Docs'],
      ['issue', 'Issue'],
    ])
    expect(
      result.groups[0]?.items.map((entry) => [
        entry.title,
        entry.anchor,
        entry.summary,
      ])
    ).toEqual([
      ['docs_check', 'docs_check', 'Check docs requirements.'],
      ['docs_write', 'docs_write', 'Write docs units.'],
    ])
    expect(
      result.groups[1]?.items.map((entry) => [
        entry.title,
        entry.anchor,
        entry.summary,
      ])
    ).toEqual([['issue_create', 'issue_create', 'Create an issue.']])
  })

  it('groups mcp-tool-registry operations by resource with anchored items', () => {
    const generated = page('api/mcp-tools', {
      title: 'MCP tools',
      entityId: 'projects-api',
      generator: 'mcp-tool-registry',
      snapshot: {
        mcpTools: [],
        mcpOperations: [
          { id: 'run.create', resource: 'run', summary: 'Create a Run.' },
          { id: 'run.get', resource: 'run', summary: 'Read one Run.' },
        ],
      },
    })
    const result = menu('mcp-tools', [generated])
    expect(result.groups.map((g) => g.title)).toEqual(['Operations: Run'])
    expect(
      result.groups[0]?.items.map((entry) => [entry.title, entry.anchor])
    ).toEqual([
      ['run.create', 'run.create'],
      ['run.get', 'run.get'],
    ])
  })
})

describe('hand-written pages', () => {
  it('keeps children under their parent with depth 1 and nests further', () => {
    const pages = [
      page('parent', { title: 'Parent', navigationOrder: 1 }),
      page('child-b', {
        title: 'B child',
        parentPageId: 'parent',
        navigationOrder: 2,
      }),
      page('child-a', {
        title: 'A child',
        parentPageId: 'parent',
        navigationOrder: 1,
      }),
      page('grandchild', { title: 'Grandchild', parentPageId: 'child-a' }),
      page('other', { title: 'Other', navigationOrder: 2 }),
    ]
    const result = menu('guides', pages, { productId: null })
    expect(result.product).toBeNull()
    const items = result.groups[0]?.items ?? []
    expect(items.map((entry) => [entry.pageKey, entry.depth])).toEqual([
      ['parent', 0],
      ['child-a', 1],
      ['grandchild', 2],
      ['child-b', 1],
      ['other', 0],
    ])
  })

  it('treats a child whose parent is not in the set as top level, and survives cycles', () => {
    const pages = [
      page('orphan', { title: 'Orphan', parentPageId: 'missing' }),
      page('a', { title: 'A', parentPageId: 'b' }),
      page('b', { title: 'B', parentPageId: 'a' }),
    ]
    const items = menu('guides', pages, { productId: null }).groups[0]?.items
    expect(items?.map((entry) => entry.pageKey).sort()).toEqual([
      'a',
      'b',
      'orphan',
    ])
    expect(items?.every((entry) => entry.depth === 0)).toBe(true)
  })

  it('orders top-level Project guides by the configured category groups, ignoring case', () => {
    const pages = [
      page('x', { title: 'Alpha', navigationOrder: 1 }),
      page('y', { title: 'concepts' }),
      page('z', { title: 'How-to guides' }),
    ]
    const result = menu('guides', pages, {
      productId: null,
      categoryGroups: ['How-To Guides', 'Concepts'],
    })
    expect(result.groups[0]?.items.map((entry) => entry.pageKey)).toEqual([
      'z',
      'y',
      'x',
    ])
    expect(
      menu('guides', pages, { productId: null }).groups[0]?.items.map(
        (entry) => entry.pageKey
      )
    ).toEqual(['x', 'y', 'z'])
  })

  it('sorts non-reference items by navigation order then title', () => {
    const pages = [
      page('late', {
        title: 'Late',
        entityId: 'projects-api',
        unitKind: 'how-to',
      }),
      page('b', {
        title: 'B',
        entityId: 'projects-api',
        unitKind: 'how-to',
        navigationOrder: 1,
      }),
      page('a', {
        title: 'A',
        entityId: 'projects-api',
        unitKind: 'how-to',
        navigationOrder: 1,
      }),
    ]
    expect(
      menu('guides', pages).groups[0]?.items.map((entry) => entry.pageKey)
    ).toEqual(['a', 'b', 'late'])
  })
})

describe('selecting pages', () => {
  it('selects the pages of one product and set only', () => {
    const placer = createPlacer(ENTITIES)
    const pages: CatalogPage[] = [
      page('a', { entityId: 'projects-api', unitKind: 'endpoint' }),
      page('b', { entityId: 'projects-sdk', unitKind: 'endpoint' }),
      page('c', { entityId: 'projects-api', unitKind: 'feature' }),
    ]
    expect(
      selectPlacedPages(placer, pages, 'projects-api', 'api-reference').map(
        (entry) => entry.id
      )
    ).toEqual(['a'])
  })
})

// ---------------------------------------------------------------------------
// Stripe-style navigation (D06, D07), over the owner's screenshot fixtures
// (plan stripe-style-documentation fixtures).

const ALL_CAPS = /^[^a-z]*[A-Z]{2,}[^a-z]*$/

/** F1: the fleet page, a Next.js route only the web app calls. */
const FLEET_FIELDS = {
  method: 'GET',
  path: '/api/delivery/fleet',
  auth: 'Authenticated Next.js API session verified via requireApiAccess in src/lib/auth/api-permission.ts.',
  permissions: [
    'module:delivery',
    'permission:delivery.view',
    'feature:projects-agents',
  ],
}
const fleetPage = (overrides: Partial<CatalogMenuPage> = {}) =>
  page('unit-6e24e2705d950fc7', {
    title: 'GET /api/delivery/fleet',
    summary:
      'Next.js BFF endpoint returning organization fleet machine status.',
    entityId: 'projects-api',
    unitKind: 'endpoint',
    fields: FLEET_FIELDS,
    endpoint: endpointPlacement({
      fields: FLEET_FIELDS,
      sourceAnchors: [{ path: 'src/app/api/delivery/fleet/route.ts' }],
      openApi: null,
    }),
    ...overrides,
  })

/** F2: one written page that covers three operations. */
const SIGN_IN_FIELDS = {
  operations: [
    { method: 'GET', path: '/v1/auth/methods' },
    { method: 'POST', path: '/v1/auth/oidc/begin' },
    { method: 'POST', path: '/v1/auth/oidc/complete' },
  ],
}
const signInPage = page('sign-in', {
  title: 'Sign-in methods and OIDC sign-in endpoints',
  entityId: 'projects-api',
  unitKind: 'endpoint',
  fields: SIGN_IN_FIELDS,
  endpoint: endpointPlacement({
    fields: SIGN_IN_FIELDS,
    sourceAnchors: [],
    openApi: null,
  }),
})

/** F4: the rest of today's API reference set. */
const GUIDANCE_FIELDS = {
  method: 'GET',
  path: '/v1/organizations/{organizationId}/guidance/version',
}
const guidancePage = page('guidance-version', {
  title: 'GET guidance version',
  entityId: 'projects-api',
  unitKind: 'endpoint',
  fields: GUIDANCE_FIELDS,
  endpoint: endpointPlacement({
    fields: GUIDANCE_FIELDS,
    sourceAnchors: [],
    openApi: null,
  }),
})
const MCP_FIELDS = { method: 'MCP TOOLS/CALL', path: '/mcp' }
const mcpPage = page('mcp-handler', {
  title: 'MCP tools/call (JSON-RPC tool handler)',
  entityId: 'projects-api',
  unitKind: 'endpoint',
  fields: MCP_FIELDS,
  endpoint: endpointPlacement({
    fields: MCP_FIELDS,
    sourceAnchors: [{ path: 'apps/api/src/mcp/handler.ts' }],
    openApi: null,
  }),
})
const routerPage = page('delivery-router', {
  title: 'Delivery HTTP Router and Controller',
  entityId: 'projects-api',
  unitKind: 'endpoint',
  fields: {
    method: 'GET, POST, PATCH, DELETE',
    path: '/v1/organizations/{organizationId}/delivery',
  },
  endpoint: endpointPlacement({
    fields: {
      method: 'GET, POST, PATCH, DELETE',
      path: '/v1/organizations/{organizationId}/delivery',
    },
    sourceAnchors: [],
    openApi: null,
  }),
})
const integrationOpenApi = page('api/reference', {
  entityId: 'projects-api',
  generator: 'openapi',
  snapshot: {
    openapi: [
      {
        operationId: 'integration.listProjects',
        method: 'get',
        path: '/v1/integration/projects',
        summary: 'List projects visible to the integration client.',
      },
      {
        operationId: 'integration.createProject',
        method: 'post',
        path: '/v1/integration/projects',
        summary: 'Create a project.',
      },
      {
        operationId: 'integration.getProject',
        method: 'get',
        path: '/v1/integration/projects/{projectId}',
        summary: 'Retrieve a project.',
      },
      {
        operationId: 'integration.createWebhookEndpoint',
        method: 'post',
        path: '/v1/integration/webhook-endpoints',
        summary: 'Register a webhook endpoint.',
      },
      {
        operationId: 'integration.sendTestEvent',
        method: 'post',
        path: '/v1/integration/webhook-endpoints/{endpointId}/test',
        summary: 'Send a test event to a webhook endpoint.',
      },
    ],
  },
})

describe('reference navigation (D06, D07)', () => {
  const f4 = [fleetPage(), signInPage, guidancePage, mcpPage, routerPage]

  it('places the fleet route in For maintainers › Web app routes, never the API reference (F1)', () => {
    const placer = createPlacer(ENTITIES)
    expect(placer.place(fleetPage()).setKey).toBe('internals')
    const api = menu('api-reference', f4)
    expect(
      api.groups.flatMap((group) => group.items.map((entry) => entry.pageId))
    ).not.toContain('unit-6e24e2705d950fc7')
    const internals = menu('internals', f4)
    const routes = internals.groups.find(
      (group) => group.title === 'Web app routes'
    )
    expect(routes?.items).toEqual([
      expect.objectContaining({
        pageId: 'unit-6e24e2705d950fc7',
        label: 'Retrieve the delivery fleet',
        method: 'GET',
        audience: 'internal',
      }),
    ])
  })

  it('keeps a stored audience and an MCP transport page out of the API reference', () => {
    const placer = createPlacer(ENTITIES)
    expect(placer.place(mcpPage).setKey).toBe('internals')
    expect(
      menu('internals', f4).groups.find(
        (group) => group.title === 'Internal routes'
      )?.items[0]?.pageId
    ).toBe('mcp-handler')
    const stored = fleetPage({
      endpoint: endpointPlacement({
        fields: { ...FLEET_FIELDS, audience: 'public' },
        sourceAnchors: [],
        openApi: null,
      }),
    })
    expect(placer.place(stored).setKey).toBe('api-reference')
  })

  it('shows one item per operation of a page that covers several, each with an anchor (F2)', () => {
    const items = menu('api-reference', f4).groups.flatMap((group) =>
      group.items.filter((entry) => entry.pageId === 'sign-in')
    )
    expect(items.map((entry) => entry.anchor)).toEqual([
      'op-get-v1-auth-methods',
      'op-post-v1-auth-oidc-begin',
      'op-post-v1-auth-oidc-complete',
    ])
    expect(items[0]).toMatchObject({ label: 'List all auth methods' })
    expect(
      items.every((entry) => entry.label && !/GET|POST/.test(entry.label))
    ).toBe(true)
  })

  it('labels a GET on a named part of a resource and keeps it in its resource (F4)', () => {
    const api = menu('api-reference', f4)
    const guidance = api.groups.find((group) => group.title === 'Guidance')
    expect(guidance?.items[0]).toMatchObject({
      label: 'Retrieve the guidance version',
      title: 'GET guidance version',
    })
  })

  it('puts operations with no reader label in Other operations, flagged (F2, F4)', () => {
    const other = menu('api-reference', f4).groups.find(
      (group) => group.key === 'other-operations'
    )
    // No rule names the OIDC begin and complete steps, so they wait for a
    // sidebarLabel or a page of their own; the router page has no single
    // operation at all.
    expect(
      other?.items.map((entry) => [entry.pageId, entry.label, entry.review])
    ).toEqual([
      ['sign-in', 'Auth oidc begin', 'label'],
      ['sign-in', 'Auth oidc complete', 'label'],
      ['delivery-router', 'Delivery HTTP Router and Controller', 'label'],
    ])
  })

  it('never titles a group in capitals, never "Api", "Auth" or "Internal" (F4)', () => {
    for (const setKey of ['api-reference', 'internals'] as const)
      for (const group of menu(setKey, [...f4, integrationOpenApi]).groups) {
        expect(group.title).not.toMatch(ALL_CAPS)
        expect([
          'Api',
          'API',
          'Auth',
          'AUTH',
          'Internal',
          'INTERNAL',
        ]).not.toContain(group.title)
      }
    expect(
      menu('api-reference', f4).groups.map((group) => group.title)
    ).toContain('Sign-in')
  })

  it('computes the five standard labels before the OpenAPI summary, and uses the summary otherwise', () => {
    const api = menu('api-reference', [integrationOpenApi])
    const projects = api.groups.find((group) => group.title === 'Projects')
    expect(projects?.items.map((entry) => entry.label)).toEqual([
      'Create a project',
      'Retrieve a project',
      'List all projects',
    ])
    const webhooks = api.groups.find(
      (group) => group.title === 'Webhook Endpoints'
    )
    expect(webhooks?.items.map((entry) => entry.label)).toEqual([
      'Create a webhook endpoint',
      'Send a test event to a webhook endpoint',
    ])
    expect(
      api.groups.flatMap((group) => group.items).every((entry) => entry.label)
    ).toBe(true)
  })

  it('uses a stored sidebarLabel before any computed label', () => {
    const api = menu('api-reference', [
      page('send', {
        title: 'Send an invoice to the customer by email',
        entityId: 'projects-api',
        unitKind: 'endpoint',
        fields: {
          method: 'POST',
          path: '/v1/invoices/{id}/send',
          sidebarLabel: 'Send an invoice',
        },
      }),
    ])
    expect(api.groups[0]?.items[0]?.label).toBe('Send an invoice')
  })

  it('labels the resource operations of an api-resource entity with its noun', () => {
    const entities = [
      ...ENTITIES,
      entity('billing-area', 'area', 'projects-api', { name: 'Billing' }),
      entity('invoices-resource', 'api-resource', 'billing-area', {
        name: 'Invoices',
      }),
      entity('invoice-model', 'module', 'invoices-resource'),
    ]
    const placer = createPlacer(entities)
    const result = buildSetMenu({
      entities,
      product: placer.byId.get('projects-api') ?? null,
      setKey: 'api-reference',
      pages: [
        endpoint('c', 'POST', '/v1/invoices', 'invoice-model'),
        endpoint('l', 'GET', '/v1/invoices', 'invoice-model'),
      ],
      categoryGroups: [],
    })
    expect(result.groups[0]).toMatchObject({
      title: 'Invoices',
      category: 'Billing',
    })
    expect(result.groups[0]?.items.map((entry) => entry.label)).toEqual([
      'Create an invoice',
      'List all invoices',
    ])
  })

  it('labels MCP tools and errors in words and keeps the raw name as the anchor', () => {
    const tools = menu(
      'mcp-tools',
      [
        page('mcp/tools', {
          entityId: 'mcp-server',
          generator: 'mcp-tool-registry',
          snapshot: {
            mcpTools: [
              {
                name: 'code_attribution_get',
                description:
                  'Show file or session attribution (harness, model, Brief, Run, commits). Pass repository with path for a file.',
              },
              {
                name: 'goal_create',
                description:
                  'Create a Goal after a bounded goals_list search. Use only for a meaningful result spanning several Issues.',
              },
            ],
          },
        }),
      ],
      { productId: 'mcp-server' }
    )
    const items = tools.groups.flatMap((group) => group.items)
    expect(items.map((entry) => [entry.anchor, entry.label])).toEqual(
      expect.arrayContaining([
        ['code_attribution_get', 'Show file or session attribution'],
        ['goal_create', 'Goal create'],
      ])
    )
    const errors = menu('error-reference', [
      integrationOpenApi,
      page('api/errors', {
        entityId: 'projects-api',
        generator: 'error-catalog',
        snapshot: {
          errors: [{ code: 'projects/rate-limit-exceeded', message: null }],
        },
      }),
    ])
      .groups.flatMap((group) => group.items)
      .find((entry) => entry.anchor === 'projects/rate-limit-exceeded')
    expect(errors).toMatchObject({
      label: 'Rate limit exceeded',
      anchor: 'projects/rate-limit-exceeded',
    })
  })
})

describe('menu labels', () => {
  it('chooses a or an by sound and singular nouns by their ending', () => {
    expect(article('invoice')).toBe('an')
    expect(article('user')).toBe('a')
    expect(article('hour')).toBe('an')
    expect(singular('statuses')).toBe('status')
    expect(singular('activities')).toBe('activity')
    expect(singular('releases')).toBe('release')
    expect(singular('guidance')).toBe('guidance')
  })

  it('applies the title rules', () => {
    expect(passesTitleRules('Send invoice reminders')).toBe(true)
    expect(passesTitleRules('GET guidance version')).toBe(false)
    expect(passesTitleRules('Execution rule evaluator')).toBe(false)
    expect(passesTitleRules('registerExtensionResources')).toBe(false)
    expect(passesTitleRules('Read /v1/projects')).toBe(false)
    expect(passesTitleRules('x'.repeat(66))).toBe(false)
  })

  it('pairs several methods and paths, and audiences operations by the OpenAPI document', () => {
    expect(
      endpointOperations({
        method: 'GET, POST',
        path: '/v1/a\n/v1/b',
      })
    ).toEqual([
      { method: 'GET', path: '/v1/a' },
      { method: 'POST', path: '/v1/b' },
    ])
    const openApi = new Set([operationKey('get', '/v1/projects/{projectId}')])
    expect(
      endpointPlacement({
        fields: { method: 'GET', path: '/v1/projects/:id' },
        sourceAnchors: [],
        openApi,
      })
    ).toEqual({ audience: 'public', group: null, review: false })
    expect(
      endpointPlacement({
        fields: { method: 'POST', path: '/v1/extensions/jobs' },
        sourceAnchors: [],
        openApi,
      })
    ).toEqual({ audience: 'internal', group: 'Internal routes', review: true })
  })
})
