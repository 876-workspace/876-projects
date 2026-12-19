import { beforeEach, describe, expect, it, vi } from 'vitest'

const prisma = vi.hoisted(() => ({
  softwareEntity: { findFirst: vi.fn(), findMany: vi.fn() },
  softwareEntityRelation: { findMany: vi.fn() },
  docsPage: { count: vi.fn() },
}))
vi.mock('../../../db/index.js', () => ({ prisma }))

const { apiIntroductionEvidence, endpointContract, introductionWithPages } =
  await import('../docs.reference-contracts.js')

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
