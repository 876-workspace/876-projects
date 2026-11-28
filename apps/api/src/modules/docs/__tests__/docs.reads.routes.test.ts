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
  resolveProject: vi.fn(),
  listReaderPages: vi.fn(),
  listPageRevisions: vi.fn(),
  searchDocs: vi.fn(),
  projectMember: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    projectMember: { findFirst: mocks.projectMember },
    softwareStatement: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.people,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'tenant' })),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
}))
vi.mock('../docs.repository.js', () => ({
  resolvePageRef: vi.fn(async () => ({ page: { id: 'page' } })),
}))
vi.mock('../docs.reads.repository.js', () => ({
  getPageWithSections: mocks.reader,
  getPendingPageWithSections: mocks.pending,
  publishedRevision: mocks.published,
  listReaderPages: mocks.listReaderPages,
  listPageRevisions: mocks.listPageRevisions,
  searchDocs: mocks.searchDocs,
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
  mocks.resolveProject.mockResolvedValue({
    id: 'project',
    tenantId: 'tenant',
    key: 'PROJ',
    name: 'Projects',
    description: null,
    visibility: 'organization',
  })
  mocks.listReaderPages.mockResolvedValue([])
  mocks.listPageRevisions.mockResolvedValue([])
  mocks.searchDocs.mockResolvedValue({
    pages: [],
    aliasPages: [],
    entityPages: [],
    sourcePages: [],
    sections: [],
  })
  mocks.projectMember.mockResolvedValue(null)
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

// ---------------------------------------------------------------------------
// Tiers (D04, D05): who receives which fields of a page detail

const RULE_FIELDS = {
  purpose: 'Adds a late fee to an overdue invoice.',
  rule: 'A 5 percent fee is added after 30 days.',
  status: 'observed',
  openQuestions: ['Is the fee taxed?'],
  enforcedAt: ['apps/api/src/billing/late-fees.ts#applyLateFee'],
  inputs: [{ name: 'dueDate', type: 'date', source: 'invoice.dueDate' }],
  sidebarLabel: 'Late fees',
}

function publishedRule() {
  const base = page()
  const section = (
    key: string,
    title: string,
    bodyMarkdown: string,
    extra = {}
  ) => ({
    id: `sec_${key}`,
    tenantId: 'tenant',
    projectId: 'project',
    pageId: 'page',
    key,
    title,
    order: 0,
    owner: 'authored',
    bodyMarkdown,
    visibility: 'internal',
    sourceFingerprint: 'fingerprint',
    verifiedRevision: 'abc1234',
    verifiedAt: 1_700_000_000n,
    possiblyStale: true,
    provenance: {
      origin: 'agent-inferred',
      trust: 'agent-attested',
      sources: [{ path: 'apps/api/src/billing/late-fees.ts' }],
      verifiedAt: 1_700_000_000,
    },
    version: 1,
    createdAt: 100n,
    updatedAt: 100n,
    ...extra,
  })
  return {
    ...base,
    unitKind: 'business-rule',
    unitKey: 'business-rule:apps/api/late-fees',
    unitStatus: 'stale',
    publishedRevisionId: 'published',
    entity: { docDepth: 'outline' },
    sections: [
      section(
        'fields',
        'Structured fields',
        `\`\`\`json\n${JSON.stringify(RULE_FIELDS)}\n\`\`\``
      ),
      section('rule', 'Rule', 'A 5 percent fee is added after 30 days.'),
      section('open-questions', 'Open questions', 'Is the fee taxed?'),
    ],
  }
}

function detailOf(body: { data: unknown }) {
  return docsPageDetailSchema.parse(body.data)
}

function storedFields(detail: ReturnType<typeof detailOf>) {
  const body = detail.sections.find((s) => s.key === 'fields')!.bodyMarkdown!
  return JSON.parse(body.replace(/^```json\n|\n```$/g, '')) as Record<
    string,
    unknown
  >
}

const MAINTAINER_VALUES = [
  'openQuestions',
  'Is the fee taxed?',
  '"status"',
  'sidebarLabel',
]

it('sends a reader no maintainer field and no readiness, approval, evidence or open-question value', async () => {
  mocks.reader.mockResolvedValue(publishedRule())
  mocks.access.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'user',
      organizationId: 'org',
      permissions: ['docs.view'],
      modules: ['documentation'],
    },
  })
  const result = await get('pages/page')
  expect(result.status).toBe(200)
  const detail = detailOf(result.body)
  const fields = storedFields(detail)
  expect(fields).toEqual({
    purpose: RULE_FIELDS.purpose,
    rule: RULE_FIELDS.rule,
    enforcedAt: RULE_FIELDS.enforcedAt,
    inputs: RULE_FIELDS.inputs,
  })
  expect(detail.sections.map((s) => s.title)).toEqual([
    'Structured fields',
    'Rule',
  ])
  expect(detail.approval).toEqual({
    awaiting: false,
    since: null,
    approvedBy: null,
    approvedAt: null,
  })
  expect(detail.publication).toEqual({
    boundary: null,
    revision: null,
    evidence: null,
  })
  expect(detail.incomplete).toBeUndefined()
  expect(detail.page.unitStatus).toBeNull()
  for (const section of detail.sections) {
    expect(section).not.toHaveProperty('possiblyStale')
    expect(section).not.toHaveProperty('provenance')
    expect(section.sourceFingerprint).toBeNull()
    expect(section.verifiedRevision).toBeNull()
  }
  const json = JSON.stringify(result.body.data)
  for (const value of MAINTAINER_VALUES) expect(json).not.toContain(value)
})

it('sends a verified maintainer every tier', async () => {
  mocks.reader.mockResolvedValue(publishedRule())
  const result = await get('pages/page')
  const detail = detailOf(result.body)
  expect(storedFields(detail)).toEqual(RULE_FIELDS)
  expect(detail.sections.map((s) => s.title)).toContain('Open questions')
  expect(detail.page.unitStatus).toBe('stale')
  expect(detail.incomplete).toBe(true)
  expect(detail.sections[0]).toMatchObject({ possiblyStale: true })
})

it('keeps every tier for a service credential with no person behind it (MCP and agents)', async () => {
  mocks.reader.mockResolvedValue(publishedRule())
  const result = await get('pages/by-key?key=module%2Fapi', SERVICE)
  expect(result.status).toBe(200)
  const detail = detailOf(result.body)
  expect(storedFields(detail)).toEqual(RULE_FIELDS)
  expect(detail.page.unitStatus).toBe('stale')
  expect(mocks.people).not.toHaveBeenCalled()
})

it('keeps every tier for an agent caller even when a person is attested', async () => {
  mocks.reader.mockResolvedValue(publishedRule())
  const result = await get('pages/page', {
    ...SERVICE,
    'x-876-agent-session': 'session',
    'x-actor-membership-id': 'reader-membership',
  })
  expect(storedFields(detailOf(result.body))).toEqual(RULE_FIELDS)
})

it.each([
  ['a member without docs.maintain', ['docs.view']],
  ['a member who cannot be resolved', null],
])(
  'strips a service read attested for %s (the web app)',
  async (_name, permissions) => {
    mocks.reader.mockResolvedValue(publishedRule())
    mocks.people.mockResolvedValue(
      permissions
        ? [
            {
              userId: 'reader',
              membershipId: 'reader-membership',
              status: 'active',
              projectsAccess: true,
              permissions,
            },
          ]
        : []
    )
    const result = await get('pages/page', {
      ...SERVICE,
      'x-actor-membership-id': 'reader-membership',
    })
    const detail = detailOf(result.body)
    expect(storedFields(detail)).not.toHaveProperty('openQuestions')
    expect(storedFields(detail)).not.toHaveProperty('status')
    expect(detail.page.unitStatus).toBeNull()
  }
)

it('keeps every tier for a service read attested for a maintainer (the web app)', async () => {
  mocks.reader.mockResolvedValue(publishedRule())
  const result = await get('pages/page', {
    ...SERVICE,
    'x-actor-membership-id': 'membership',
  })
  expect(storedFields(detailOf(result.body))).toEqual(RULE_FIELDS)
})

it('strips a service read when the person directory is unavailable', async () => {
  mocks.reader.mockResolvedValue(publishedRule())
  mocks.people.mockRejectedValue(new SessionIdentityUnavailable())
  const result = await get('pages/page', {
    ...SERVICE,
    'x-actor-membership-id': 'membership',
  })
  expect(result.status).toBe(200)
  expect(storedFields(detailOf(result.body))).not.toHaveProperty(
    'openQuestions'
  )
})

it('hides private-project docs from a signed-in non-member and allows a project member (Blocker 4)', async () => {
  mocks.resolveProject.mockResolvedValue({
    id: 'private-project',
    tenantId: 'tenant',
    key: 'PRIV',
    name: 'Private',
    description: null,
    visibility: 'private',
  })
  mocks.reader.mockResolvedValue(publishedRule())
  mocks.projectMember.mockResolvedValue(null)

  const nonMemberPage = await get('pages/page')
  expect(nonMemberPage.status).toBe(404)
  expect(nonMemberPage.body.error?.code).toBe('projects/project-not-found')

  const nonMemberByKey = await get('pages/by-key?key=module%2Fapi')
  expect(nonMemberByKey.status).toBe(404)
  expect(nonMemberByKey.body.error?.code).toBe('projects/project-not-found')

  const nonMemberPending = await get('pages/page?includePending=true')
  expect(nonMemberPending.status).toBe(404)
  expect(nonMemberPending.body.error?.code).toBe('projects/project-not-found')

  // Member of the private project can read its docs.
  mocks.projectMember.mockResolvedValue({ id: 'prjmem_1' })
  const memberPage = await get('pages/page')
  expect(memberPage.status).toBe(200)
  expect(memberPage.body.error).toBeNull()
})
