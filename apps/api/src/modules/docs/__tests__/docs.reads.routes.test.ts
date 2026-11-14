import express from 'express'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  docsCatalogSchema,
  docsPageDetailSchema,
  docsSetMenuSchema,
} from '@876/projects/contracts'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import { SessionIdentityUnavailable } from '../../../platform/identity-unavailable.js'

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  access: vi.fn(),
  people: vi.fn(),
  reader: vi.fn(),
  pending: vi.fn(),
  published: vi.fn(),
  entities: vi.fn(),
  catalogPages: vi.fn(),
  menuPages: vi.fn(),
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.people,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'tenant' })),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: vi.fn(async () => ({
    id: 'project',
    key: 'PROJ',
    name: 'Projects',
    description: null,
  })),
}))
vi.mock('../docs.repository.js', () => ({
  resolvePageRef: vi.fn(async () => ({ page: { id: 'page' } })),
}))
vi.mock('../docs.reads.repository.js', () => ({
  getPageWithSections: mocks.reader,
  getPendingPageWithSections: mocks.pending,
  publishedRevision: mocks.published,
}))
vi.mock('../docs.catalog.repository.js', () => ({
  listCatalogEntities: mocks.entities,
  listCatalogPages: mocks.catalogPages,
  loadMenuPages: mocks.menuPages,
}))
vi.mock('../docs.project-config.js', () => ({
  getProjectConfig: vi.fn(async () => ({
    data: { categoryGroups: [] },
    error: null,
  })),
}))
vi.mock('../docs.approval.repository.js', () => ({
  pendingApproval: vi.fn(async () => ({ id: 'pending', createdAt: 123n })),
}))
vi.mock('../docs-team-authorization.js', () => ({
  docsTeamAuthorization:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
}))
import { createDocsRouter } from '../docs.routes.js'
import { errorHandler } from '../../../http/error-handler.js'

function page() {
  return {
    id: 'page',
    tenantId: 'tenant',
    projectId: 'project',
    key: 'module/api',
    title: 'API',
    summary: null,
    mode: 'reference',
    audience: 'developer',
    visibility: 'internal',
    lifecycle: 'active',
    entityId: null,
    entity: null,
    unitKind: 'module',
    unitKey: 'module:apps/api',
    unitStatus: 'draft',
    sourceAnchors: [],
    sourceReferences: [],
    parentPageId: null,
    navigationOrder: null,
    publishedRevisionId: null,
    structureVersion: 1,
    createdAt: 100n,
    updatedAt: 123n,
    sections: [],
    revisions: [
      {
        id: 'pending',
        createdAt: 123n,
        sections: [
          {
            id: 'snapshot',
            sectionId: null,
            key: 'overview',
            title: 'Overview',
            order: 0,
            owner: 'authored',
            bodyMarkdown: 'Pending new page content.',
            contentFormat: 'markdown',
            contentJson: null,
            provenance: null,
            version: 1,
            baseVersion: 0,
            removed: false,
          },
        ],
      },
    ],
  }
}

function get(
  path: string,
  headers: Record<string, string> = { authorization: 'Bearer person' }
) {
  const app = express()
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId/docs',
    createDocsRouter()
  )
  app.use(errorHandler)
  return new Promise<{
    status: number
    body: { data: unknown; error: { code: string } | null }
  }>((resolve, reject) => {
    const req = new IncomingMessage(new Socket())
    req.method = 'GET'
    req.url = `/v1/organizations/org/projects/project/docs/${path}`
    req.headers = headers
    const res = new ServerResponse(req)
    vi.spyOn(res, 'end').mockImplementation((chunk?: unknown) => {
      resolve({
        status: res.statusCode,
        body: JSON.parse(String(chunk ?? '{}')),
      })
      return res
    })
    app(req, res, reject)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: mocks.verify,
      resolveSessionAccess: mocks.access,
    },
    entitlements: {
      resolveModules: async () => ['documentation'],
      resolveTeamEntitlements: async () => null,
    },
  })
  mocks.verify.mockResolvedValue({
    userId: 'user',
    organizationId: 'org',
    realm: 'enterprise',
  })
  mocks.access.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'user',
      organizationId: 'org',
      permissions: ['docs.maintain'],
      modules: ['documentation'],
    },
  })
  mocks.people.mockResolvedValue([
    {
      userId: 'user',
      membershipId: 'membership',
      status: 'active',
      projectsAccess: true,
      permissions: ['docs.maintain'],
      memberType: 'member',
    },
  ])
  mocks.reader.mockResolvedValue(null)
  mocks.pending.mockResolvedValue(page())
  mocks.published.mockResolvedValue(null)
  mocks.entities.mockResolvedValue([])
  mocks.catalogPages.mockResolvedValue([])
  mocks.menuPages.mockImplementation(
    async (_t: string, _p: string, pages: unknown[]) =>
      pages.map((entry) => ({
        ...(entry as object),
        fields: {},
        snapshot: null,
      }))
  )
})

it.each([
  'pages/page?includePending=true',
  'pages/by-key?key=module%2Fapi&includePending=true',
])(
  'returns pending new page content for a verified maintainer through %s',
  async (path) => {
    const result = await get(path)
    expect(result.status).toBe(200)
    expect(result.body.error).toBeNull()
    const detail = docsPageDetailSchema.parse(result.body.data)
    expect(detail.page.publishedRevisionId).toBeNull()
    expect(detail.approval).toEqual({
      awaiting: true,
      since: 123,
      approvedBy: null,
      approvedAt: null,
    })
    expect(detail.sections.map((section) => section.bodyMarkdown)).toEqual([
      'Pending new page content.',
    ])
    expect(mocks.pending).toHaveBeenCalledExactlyOnceWith(
      'tenant',
      'project',
      'page'
    )
    expect(mocks.reader).not.toHaveBeenCalled()
  }
)

it.each(['', '?includePending=false'])(
  'hides an unpublished page without opt-in %s',
  async (query) => {
    const result = await get(`pages/page${query}`)
    expect(result.status).toBe(404)
    expect(result.body.data).toBeNull()
    expect(result.body.error?.code).toBe('projects/docs-page-not-found')
    expect(mocks.pending).not.toHaveBeenCalled()
    expect(mocks.people).not.toHaveBeenCalled()
  }
)

it('keeps readers on the previous published content', async () => {
  const published = page()
  mocks.reader.mockResolvedValue({
    ...published,
    publishedRevisionId: 'published',
    sections: [
      {
        id: 'section',
        tenantId: 'tenant',
        projectId: 'project',
        pageId: 'page',
        key: 'overview',
        title: 'Overview',
        order: 0,
        owner: 'authored',
        bodyMarkdown: 'Previously published content.',
        visibility: 'internal',
        sourceFingerprint: null,
        verifiedRevision: null,
        verifiedAt: null,
        version: 1,
        createdAt: 100n,
        updatedAt: 100n,
      },
    ],
  })
  const result = await get('pages/page')
  expect(result.status).toBe(200)
  expect(result.body.error).toBeNull()
  expect(
    docsPageDetailSchema
      .parse(result.body.data)
      .sections.map((s) => s.bodyMarkdown)
  ).toEqual(['Previously published content.'])
  expect(mocks.pending).not.toHaveBeenCalled()
})

it('forbids a verified non-maintainer even if the session access claims docs.maintain', async () => {
  mocks.people.mockResolvedValue([
    {
      userId: 'user',
      membershipId: 'membership',
      status: 'active',
      projectsAccess: true,
      permissions: ['docs.view'],
    },
  ])
  const result = await get('pages/page?includePending=true')
  expect(result.status).toBe(403)
  expect(result.body.data).toBeNull()
  expect(result.body.error?.code).toBe('projects/docs-approval-forbidden')
  expect(mocks.pending).not.toHaveBeenCalled()
  expect(mocks.reader).not.toHaveBeenCalled()
})

it('forbids agents that spoof maintainer headers', async () => {
  const result = await get('pages/page?includePending=true', {
    'x-876-service-token': 'scoped-test-token',
    'x-actor-membership-id': 'membership',
    'x-actor-permissions': 'docs.maintain',
  })
  expect(result.status).toBe(403)
  expect(result.body.data).toBeNull()
  expect(result.body.error?.code).toBe('projects/docs-approval-forbidden')
  expect(mocks.people).not.toHaveBeenCalled()
  expect(mocks.pending).not.toHaveBeenCalled()
})

it('fails closed on a person-directory outage', async () => {
  mocks.people.mockRejectedValue(new SessionIdentityUnavailable())
  const result = await get('pages/page?includePending=true')
  expect(result.status).toBe(503)
  expect(result.body.data).toBeNull()
  expect(result.body.error?.code).toBe('projects/identity-unavailable')
  expect(mocks.pending).not.toHaveBeenCalled()
})

it('rejects malformed opt-in values', async () => {
  const result = await get('pages/page?includePending=1')
  expect(result.status).toBe(400)
  expect(result.body.data).toBeNull()
  expect(mocks.pending).not.toHaveBeenCalled()
})

const SERVICE = { 'x-876-service-token': 'scoped-test-token' }
const CATALOG_ENTITIES = [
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
]

it('serves the catalog of a Project', async () => {
  mocks.entities.mockResolvedValue(CATALOG_ENTITIES)
  mocks.catalogPages.mockResolvedValue([
    {
      id: 'dpg_1',
      key: 'unit-1',
      title: 'Issues',
      summary: null,
      entityId: 'ent_api',
      unitKind: 'endpoint',
      generator: null,
      parentPageId: null,
      navigationOrder: null,
    },
  ])
  const result = await get('catalog', SERVICE)
  expect(result.status).toBe(200)
  expect(docsCatalogSchema.parse(result.body.data).products).toMatchObject([
    { key: 'projects-api', sets: [{ key: 'api-reference', pageCount: 1 }] },
  ])
})

it('serves a doc set menu and answers not-found for unknown sets and products', async () => {
  mocks.entities.mockResolvedValue(CATALOG_ENTITIES)
  const menu = await get(
    'catalog/sets/api-reference?product=projects-api',
    SERVICE
  )
  expect(menu.status).toBe(200)
  expect(docsSetMenuSchema.parse(menu.body.data)).toMatchObject({
    product: { key: 'projects-api' },
    set: { key: 'api-reference' },
    groups: [],
  })
  const unknownSet = await get('catalog/sets/wiki', SERVICE)
  expect(unknownSet.status).toBe(404)
  expect(unknownSet.body.error?.code).toBe('projects/not-found')
  const unknownProduct = await get('catalog/sets/guides?product=nope', SERVICE)
  expect(unknownProduct.status).toBe(404)
  const strict = await get('catalog/sets/guides?other=1', SERVICE)
  expect(strict.status).toBe(400)
})

it('requires the internal key for catalog reads', async () => {
  const result = await get('catalog')
  expect(result.status).not.toBe(200)
})
