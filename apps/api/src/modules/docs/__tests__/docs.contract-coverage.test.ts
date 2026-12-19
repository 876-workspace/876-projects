import { beforeEach, describe, expect, it, vi } from 'vitest'

const prisma = vi.hoisted(() => ({
  softwareEntity: { findMany: vi.fn() },
  softwareEntityRelation: { findMany: vi.fn() },
  docsPage: { findMany: vi.fn() },
  docsErrorAnnotation: { findMany: vi.fn() },
}))
vi.mock('../../../db/index.js', () => ({ prisma }))

const { errorReference, loadContractItems, summarizeContractCoverage } =
  await import('../docs.contract-coverage.js')

const entity = (
  id: string,
  kind: string,
  key: string,
  name: string,
  details: Record<string, unknown> = {}
) => ({ id, kind, key, name, attributes: { details } })

const ENTITIES = [
  entity(
    'm1',
    'sdk-method',
    'sdk-method:packages/sdk/issues.list',
    'issues.list'
  ),
  entity(
    'm2',
    'sdk-method',
    'sdk-method:packages/sdk/issues.create',
    'issues.create'
  ),
  entity(
    'm3',
    'sdk-method',
    'sdk-method:packages/sdk/goals.list',
    'goals.list'
  ),
  entity('r1', 'sdk-resource', 'sdk-resource:packages/sdk/issues', 'issues'),
  entity(
    'e1',
    'api-endpoint',
    'endpoint:apps/api/GET /v1/issues',
    'GET /v1/issues',
    {
      method: 'GET',
      path: '/v1/issues',
      resource: 'issues',
    }
  ),
  entity('x1', 'error', 'error:apps/api/api/forbidden', 'api/forbidden', {
    code: 'api/forbidden',
    domain: 'api',
    status: 403,
    category: 'authorization',
    retryable: false,
    message: 'You cannot do that.',
  }),
]

beforeEach(() => {
  vi.clearAllMocks()
  prisma.softwareEntity.findMany.mockResolvedValue(ENTITIES)
  prisma.docsPage.findMany.mockResolvedValue([
    // An overview bound to the resource: it never covers the methods.
    {
      key: 'sdk/issues',
      unitKey: 'sdk-resource:packages/sdk/issues',
      unitStatus: null,
      publishedRevisionId: 'rev_1',
      archivedAt: null,
      sections: [],
    },
    {
      key: 'sdk/issues/create',
      unitKey: 'sdk-method:packages/sdk/issues.create',
      unitStatus: null,
      publishedRevisionId: null,
      archivedAt: null,
      sections: [],
    },
  ])
  prisma.docsErrorAnnotation.findMany.mockResolvedValue([
    {
      code: 'api/forbidden',
      version: 1,
      annotation: { meaning: 'No permission.', trigger: 'Missing role.' },
      draftAnnotation: null,
    },
  ])
})

describe('contract coverage (D11)', () => {
  it('counts an overview page for itself only, never for the methods below it', async () => {
    const items = await loadContractItems('ten_1', 'prj_1')
    const state = Object.fromEntries(
      items.map((item) => [item.entityKey, item.state])
    )
    expect(state).toEqual({
      'sdk-method:packages/sdk/issues.list': 'missing',
      'sdk-method:packages/sdk/issues.create': 'unverified',
      'sdk-method:packages/sdk/goals.list': 'missing',
      'sdk-resource:packages/sdk/issues': 'current',
      'endpoint:apps/api/GET /v1/issues': 'missing',
      'error:apps/api/api/forbidden': 'partial',
    })
    const summary = summarizeContractCoverage(items)
    expect(summary.totals).toMatchObject({
      missing: 3,
      unverified: 1,
      current: 1,
      partial: 1,
    })
    expect(
      summary.byPublication.find((row) => row.publication === 'sdk-reference')
        ?.counts
    ).toMatchObject({ missing: 2, unverified: 1, current: 1 })
    expect(
      summary.byKind.find((row) => row.kind === 'sdk-method')?.counts
    ).toMatchObject({ missing: 2, unverified: 1, current: 0 })
    expect(
      summary.byResource.find(
        (row) =>
          row.publication === 'sdk-reference' && row.resource === 'issues'
      )?.counts
    ).toMatchObject({ missing: 1, unverified: 1, current: 1 })
  })

  it('filters entries by saved view', async () => {
    const items = await loadContractItems('ten_1', 'prj_1')
    expect(
      summarizeContractCoverage(items, {
        view: 'undocumented-sdk-methods',
      }).entries.map((entry) => entry.name)
    ).toEqual(['goals.list', 'issues.list'])
    expect(
      summarizeContractCoverage(items, {
        view: 'awaiting-publication',
      }).entries.map((entry) => entry.pageKey)
    ).toEqual(['sdk/issues/create'])
    expect(
      summarizeContractCoverage(items, {
        view: 'missing-error-references',
      }).entries.map((entry) => entry.name)
    ).toEqual(['api/forbidden'])
    const limited = summarizeContractCoverage(items, { limit: 2 })
    expect(limited.entries).toHaveLength(2)
    expect(limited.hasMore).toBe(true)
  })

  it('lists each error code with the endpoints and SDK methods that raise it', async () => {
    prisma.softwareEntityRelation.findMany.mockImplementation(
      async ({ where }: { where: { type: string } }) =>
        where.type === 'raises'
          ? [{ fromEntityId: 'e1', toEntityId: 'x1' }]
          : [{ fromEntityId: 'm1', toEntityId: 'e1' }]
    )
    const [entry] = await errorReference('ten_1', 'prj_1')
    expect(entry).toMatchObject({
      code: 'api/forbidden',
      service: 'apps/api',
      status: 403,
      category: 'authorization',
      retryable: false,
      state: 'partial',
      annotation: {
        meaning: 'No permission.',
        trigger: 'Missing role.',
        recovery: null,
      },
      endpoints: [{ method: 'GET', path: '/v1/issues', pageKey: null }],
      sdkMethods: [{ name: 'issues.list', pageKey: null }],
    })
  })
})
