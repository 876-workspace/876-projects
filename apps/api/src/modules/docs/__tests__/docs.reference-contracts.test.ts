import { beforeEach, describe, expect, it, vi } from 'vitest'

const prisma = vi.hoisted(() => ({
  softwareEntity: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  softwareEntityRelation: { findMany: vi.fn() },
  docsPage: { count: vi.fn(), findMany: vi.fn() },
}))
vi.mock('../../../db/index.js', () => ({ prisma }))

const {
  apiIntroductionEvidence,
  endpointContract,
  introductionWithPages,
  keyContainer,
  sdkMethodContract,
  sdkSetupEvidence,
  typeContract,
  unionDiscriminator,
  uncoveredEndpoints,
} = await import('../docs.reference-contracts.js')

const entity = (
  kind: string,
  name: string,
  details: Record<string, unknown>,
  lifecycle = 'active'
) => ({
  key: `${kind}:${name}`,
  name,
  kind,
  lifecycle,
  attributes: { details },
})

beforeEach(() => vi.clearAllMocks())

describe('endpointContract', () => {
  it('lists the codes an endpoint raises and the SDK methods that implement it', async () => {
    prisma.softwareEntity.findFirst.mockResolvedValue({
      id: 'swent_ep',
      key: 'endpoint:services/api/POST /v1/customers',
    })
    prisma.softwareEntityRelation.findMany.mockResolvedValue([
      {
        type: 'raises',
        fromEntity: entity('api-endpoint', 'POST /v1/customers', {}),
        toEntity: entity('error', 'api/customer-exists', {
          code: 'api/customer-exists',
          status: 409,
          message: 'A customer with this email already exists.',
        }),
      },
      {
        type: 'raises',
        fromEntity: entity('api-endpoint', 'POST /v1/customers', {}),
        toEntity: entity('error', 'api/invalid', {
          code: 'api/invalid',
          status: 400,
        }),
      },
      {
        type: 'raises',
        fromEntity: entity('api-endpoint', 'POST /v1/customers', {}),
        toEntity: entity('error', 'api/gone', { status: 410 }, 'removed'),
      },
      {
        type: 'implements',
        fromEntity: entity('sdk-method', 'customers.create', {
          signature: 'create(body: CustomerCreate): Promise<Customer>',
        }),
        toEntity: entity('api-endpoint', 'POST /v1/customers', {}),
      },
    ])
    const contract = await endpointContract(
      'ten_1',
      'prj_1',
      'endpoint:services/api/POST /v1/customers'
    )
    expect(prisma.softwareEntity.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          key: 'endpoint:services/api/POST /v1/customers',
          kind: 'api-endpoint',
        }),
      })
    )
    expect(contract).toEqual({
      entityKey: 'endpoint:services/api/POST /v1/customers',
      raises: [
        { code: 'api/invalid', status: 400, message: null },
        {
          code: 'api/customer-exists',
          status: 409,
          message: 'A customer with this email already exists.',
        },
      ],
      sdkMethods: [
        {
          key: 'sdk-method:customers.create',
          name: 'customers.create',
          signature: 'create(body: CustomerCreate): Promise<Customer>',
        },
      ],
    })
  })

  it('is null when discovery has not stored the endpoint', async () => {
    prisma.softwareEntity.findFirst.mockResolvedValue(null)
    expect(await endpointContract('ten_1', 'prj_1', 'endpoint:x')).toBeNull()
    expect(prisma.softwareEntityRelation.findMany).not.toHaveBeenCalled()
  })
})

describe('apiIntroductionEvidence', () => {
  it('reads only stored facts from endpoints, errors and SDKs', async () => {
    prisma.softwareEntity.findMany.mockResolvedValue([
      entity('api-endpoint', 'GET /v1/organizations/:org/customers', {
        method: 'GET',
        path: '/v1/organizations/:org/customers',
        resource: 'customers',
        parameters: [
          { name: 'limit', in: 'query' },
          { name: 'starting_after', in: 'query' },
        ],
      }),
      entity('api-endpoint', 'POST /v1/organizations/:org/customers', {
        method: 'POST',
        path: '/v1/organizations/:org/customers',
        resource: 'customers',
        parameters: [{ name: 'Idempotency-Key', in: 'header' }],
      }),
      entity('error', 'api/rate-limited', {
        code: 'api/rate-limited',
        status: 429,
      }),
      entity('sdk', '@876/projects', { package: '@876/projects' }),
    ])
    prisma.docsPage.count.mockResolvedValue(0)
    const evidence = await apiIntroductionEvidence('ten_1', 'prj_1', 'CRM')
    expect(evidence).toMatchObject({
      projectName: 'CRM',
      endpointCount: 2,
      resourceNames: ['customers'],
      versionPrefixes: ['v1'],
      baseUrls: [],
      authSchemes: [],
      organizationScoped: true,
      paginationParameters: ['limit', 'starting_after'],
      idempotencyHeaders: ['Idempotency-Key'],
      rateLimitCodes: ['api/rate-limited'],
      errorCount: 1,
      eventCount: 0,
      sdkNames: ['@876/projects'],
    })
    const sections = introductionWithPages(evidence, [
      { key: 'api/authentication', title: 'Authentication' },
    ])
    const byKey = Object.fromEntries(sections.map((s) => [s.key, s]))
    expect(byKey.authentication).toMatchObject({
      status: 'not-documented',
      pageKey: 'api/authentication',
    })
    expect(byKey.webhooks?.status).toBe('not-supported')
    expect(byKey.idempotency?.status).toBe('documented')
    expect(byKey['base-url']?.facts).toEqual([])
  })
})

describe('SDK contracts (D05)', () => {
  it('reads the container from a contract key', () => {
    expect(keyContainer('sdk-method:packages/sdk/issues.list')).toBe(
      'packages/sdk'
    )
  })

  it('links a method’s parameter and return types to type pages, and names its endpoint', async () => {
    prisma.softwareEntity.findFirst.mockImplementation(
      async ({ where }: { where: { kind: string } }) =>
        where.kind === 'sdk-method'
          ? {
              id: 'swent_m',
              key: 'sdk-method:packages/sdk/issues.list',
              name: 'issues.list',
              attributes: {
                details: {
                  signature:
                    'list(orgId: string, params?: IssueListParams): Promise<IssueList>',
                  parameters: [
                    {
                      name: 'orgId',
                      type: 'string',
                      required: true,
                      default: null,
                    },
                    {
                      name: 'params',
                      type: 'IssueListParams',
                      required: false,
                      default: null,
                    },
                  ],
                  returns: 'Promise<IssueList>',
                },
              },
            }
          : where.kind === 'sdk'
            ? { attributes: { details: { client: 'projects' } } }
            : where.kind === 'api-endpoint'
              ? { id: 'swent_ep', key: 'endpoint:services/api/GET /v1/issues' }
              : null
    )
    prisma.softwareEntity.findMany.mockResolvedValue([
      { key: 'type:packages/sdk/IssueListParams', name: 'IssueListParams' },
      { key: 'type:packages/sdk/IssueList', name: 'IssueList' },
    ])
    prisma.docsPage.findMany.mockImplementation(
      async ({ where }: { where: { unitKey: { in: string[] } } }) =>
        where.unitKey.in.flatMap((key) =>
          key === 'type:packages/sdk/IssueList'
            ? [{ key: 'sdk/types/issue-list', unitKey: key }]
            : key === 'endpoint:services/api/GET /v1/issues'
              ? [{ key: 'api/issues/list', unitKey: key }]
              : []
        )
    )
    prisma.softwareEntityRelation.findMany.mockImplementation(
      async ({ where }: { where: { fromEntityId?: string; type?: string } }) =>
        where.fromEntityId === 'swent_m'
          ? [
              {
                toEntity: {
                  id: 'swent_ep',
                  key: 'endpoint:services/api/GET /v1/issues',
                  kind: 'api-endpoint',
                  lifecycle: 'active',
                  attributes: {
                    details: { method: 'GET', path: '/v1/issues' },
                  },
                },
              },
            ]
          : [
              {
                type: 'raises',
                fromEntity: entity('api-endpoint', 'GET /v1/issues', {}),
                toEntity: entity('error', 'api/forbidden', {
                  code: 'api/forbidden',
                  status: 403,
                }),
              },
            ]
    )
    const contract = await sdkMethodContract(
      'ten_1',
      'prj_1',
      'sdk-method:packages/sdk/issues.list'
    )
    expect(contract).toMatchObject({
      kind: 'sdk-method',
      qualifiedName: 'projects.issues.list',
      parameters: [
        { name: 'orgId', typePageKey: null },
        { name: 'params', required: false, typePageKey: null },
      ],
      returns: {
        type: 'Promise<IssueList>',
        typePageKey: 'sdk/types/issue-list',
        delivery: 'object',
      },
      endpoint: {
        method: 'GET',
        path: '/v1/issues',
        pageKey: 'api/issues/list',
      },
      raises: [{ code: 'api/forbidden', status: 403, message: null }],
    })
  })

  it('reads a discriminated union type', async () => {
    prisma.softwareEntity.findFirst.mockResolvedValue({
      key: 'type:packages/sdk/SendResult',
      name: 'SendResult',
      attributes: {
        details: {
          kind: 'type',
          properties: [],
          members: [
            "{ status: 'sent'; messageId: string }",
            "{ status: 'failed'; error: SendError }",
          ],
        },
      },
    })
    prisma.softwareEntity.findMany.mockResolvedValue([
      { key: 'type:packages/sdk/SendError', name: 'SendError' },
    ])
    prisma.docsPage.findMany.mockResolvedValue([
      { key: 'sdk/types/send-error', unitKey: 'type:packages/sdk/SendError' },
    ])
    const contract = await typeContract(
      'ten_1',
      'prj_1',
      'type:packages/sdk/SendResult'
    )
    expect(contract).toMatchObject({
      kind: 'type',
      name: 'SendResult',
      discriminator: 'status',
      members: [{ typePageKey: null }, { typePageKey: 'sdk/types/send-error' }],
    })
  })

  it('finds the discriminator only when every variant sets it to a literal', () => {
    expect(
      unionDiscriminator([
        '{ ok: true; data: Issue }',
        '{ ok: false; error: string }',
      ])
    ).toBe('ok')
    expect(unionDiscriminator(['{ a: string }', '{ b: string }'])).toBeNull()
    expect(unionDiscriminator(["'a'"])).toBeNull()
  })

  it('lists endpoints with no SDK method, except recorded exclusions', async () => {
    prisma.softwareEntity.findMany.mockResolvedValue([
      {
        id: 'e1',
        key: 'endpoint:api/GET /v1/issues',
        attributes: { details: { method: 'GET', path: '/v1/issues' } },
      },
      {
        id: 'e2',
        key: 'endpoint:api/POST /v1/webhooks/stripe',
        attributes: {
          details: {
            method: 'POST',
            path: '/v1/webhooks/stripe',
            sdkExclusion: 'Called by Stripe, not by clients.',
          },
        },
      },
      {
        id: 'e3',
        key: 'endpoint:api/DELETE /v1/issues/:id',
        attributes: { details: { method: 'DELETE', path: '/v1/issues/:id' } },
      },
    ])
    prisma.softwareEntityRelation.findMany.mockResolvedValue([
      { toEntityId: 'e1' },
    ])
    prisma.docsPage.findMany.mockResolvedValue([])
    expect(await uncoveredEndpoints('ten_1', 'prj_1')).toEqual([
      {
        entityKey: 'endpoint:api/DELETE /v1/issues/:id',
        method: 'DELETE',
        path: '/v1/issues/:id',
        pageKey: null,
      },
    ])
  })

  it('reads set-up evidence from the SDK, its methods and types', async () => {
    prisma.softwareEntity.findFirst.mockResolvedValue({
      name: '@876/projects',
      attributes: {
        details: {
          package: '@876/projects',
          version: '2.1.0',
          client: 'projects',
        },
      },
    })
    prisma.softwareEntity.findMany.mockImplementation(
      async ({ where }: { where: { kind: string } }) =>
        where.kind === 'sdk-resource'
          ? [{ name: 'issues' }]
          : [
              {
                name: 'issues.list',
                attributes: {
                  details: {
                    returns: 'Promise<{ data: Issue[]; error: null }>',
                    parameters: [{ name: 'cursor', type: 'string' }],
                  },
                },
              },
            ]
    )
    prisma.softwareEntity.count.mockResolvedValue(4)
    const evidence = await sdkSetupEvidence('ten_1', 'prj_1', 'packages/sdk')
    expect(evidence).toMatchObject({
      packageName: '@876/projects',
      packageVersion: '2.1.0',
      client: 'projects',
      methodCount: 1,
      resourceNames: ['issues'],
      deliveries: { envelope: 1 },
      pagingMethods: ['issues.list'],
    })
  })
})
