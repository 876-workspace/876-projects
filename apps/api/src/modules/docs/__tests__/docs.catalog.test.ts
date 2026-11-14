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
  it('orders a resource as object, create, retrieve, update, list, delete', () => {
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
      'list',
      'del',
    ])
    expect(issues?.items.map((entry) => entry.operation)).toEqual([
      'create',
      'retrieve',
      'update',
      'list',
      'delete',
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

  it('adds Errors to Basics and lists the codes after the resources', () => {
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
    expect(result.groups.map((group) => group.title)).toEqual([
      'Basics',
      'Goals',
      'General',
      'Errors',
    ])
    expect(result.groups[0]?.items.at(-1)).toMatchObject({
      title: 'Errors',
      anchor: 'errors',
      pageKey: 'api/errors',
    })
    expect(result.groups.at(-1)?.items.map((entry) => entry.anchor)).toEqual([
      'projects/forbidden',
      'projects/not-found',
    ])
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
