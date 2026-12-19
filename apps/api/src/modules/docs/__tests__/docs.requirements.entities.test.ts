import { beforeEach, describe, expect, it, vi } from 'vitest'

const prisma = vi.hoisted(() => ({
  softwareBinding: { findMany: vi.fn() },
  softwareBindingLink: { findMany: vi.fn() },
  softwareEntity: { findMany: vi.fn() },
  softwareEntityRelation: { findMany: vi.fn() },
  docsPublication: { findMany: vi.fn() },
  docsPage: { findMany: vi.fn() },
}))
const coverage = vi.hoisted(() => ({ loadContractItems: vi.fn() }))
vi.mock('../../../db/index.js', () => ({ prisma }))
vi.mock('../docs.contract-coverage.js', () => coverage)

const { entityCheck, outdatedDrafts, planRequiredChanges } =
  await import('../docs.requirements.entities.js')

const entity = (
  id: string,
  kind: string,
  key: string,
  name: string,
  updatedAt = 100
) => ({
  id,
  kind,
  key,
  name,
  updatedAt,
})

const METHOD = entity(
  'm1',
  'sdk-method',
  'sdk-method:packages/sdk/issues.create',
  'issues.create',
  200
)
const NEW_TYPE = entity(
  't1',
  'type',
  'type:packages/sdk/IssueCreateInput',
  'IssueCreateInput'
)
const OLD_TYPE = entity('t2', 'type', 'type:packages/sdk/Issue', 'Issue')
const ENDPOINT = entity(
  'e1',
  'api-endpoint',
  'endpoint:apps/api/POST /v1/issues',
  'POST /v1/issues'
)
const NEW_ERROR = entity(
  'x1',
  'error',
  'error:apps/api/api/issue-locked',
  'api/issue-locked'
)
const OLD_ERROR = entity(
  'x2',
  'error',
  'error:apps/api/api/forbidden',
  'api/forbidden'
)

const related = new Map([
  [
    'm1',
    [
      { type: 'uses-type' as const, entity: NEW_TYPE },
      { type: 'uses-type' as const, entity: OLD_TYPE },
      { type: 'implements' as const, entity: ENDPOINT },
    ],
  ],
  [
    'e1',
    [
      { type: 'raises' as const, entity: NEW_ERROR },
      { type: 'raises' as const, entity: OLD_ERROR },
    ],
  ],
])

const states = new Map([
  [METHOD.key, 'current'],
  [NEW_TYPE.key, 'missing'],
  [OLD_TYPE.key, 'current'],
  [ENDPOINT.key, 'missing'],
  [NEW_ERROR.key, 'missing'],
  [OLD_ERROR.key, 'current'],
  ['sdk-method:packages/sdk/goals.list', 'missing'],
])

const methodPage = {
  key: 'sdk/issues/create',
  unitKind: 'sdk-method',
  fields: {},
  updatedAt: 150,
  hasDraft: false,
}

describe('planRequiredChanges (D05, D09)', () => {
  it('requires the changed method, its new type, its endpoint and the endpoint’s new error, and nothing else', () => {
    const plan = planRequiredChanges({
      affected: [{ ...METHOD, paths: ['packages/sdk/src/issues.ts'] }],
      related,
      pages: new Map([[METHOD.key, methodPage]]),
      states,
      publications: [
        { kind: 'sdk-reference', slug: 'sdk-reference', subjectKey: null },
        { kind: 'api-reference', slug: 'api-reference', subjectKey: null },
        { kind: 'error-reference', slug: 'error-reference', subjectKey: null },
      ],
      depth: 'standard',
      gate: 'contracts',
    })
    expect(
      plan.requiredChanges.map((change) => [change.entityKey, change.action])
    ).toEqual([
      [METHOD.key, 'update'],
      [NEW_TYPE.key, 'create'],
      [ENDPOINT.key, 'create'],
      [NEW_ERROR.key, 'create'],
    ])
    const method = plan.requiredChanges[0]!
    expect(method).toMatchObject({
      unitKind: 'sdk-method',
      publication: {
        kind: 'sdk-reference',
        slug: 'sdk-reference',
        exists: true,
      },
      pageKey: 'sdk/issues/create',
      satisfied: false,
    })
    expect(method.missingFields).toEqual(
      expect.arrayContaining(['signature', 'parameters'])
    )
    expect(method.template).toContain('sdk-method')
    expect(plan.requiredChanges[1]!.reason).toBe(
      'issues.create uses IssueCreateInput, which has no page.'
    )
    expect(plan.completionBlocked).toBe(true)
  })

  it('reports a missing SDK reference for provisioning', () => {
    const plan = planRequiredChanges({
      affected: [{ ...METHOD, paths: ['packages/sdk/src/issues.ts'] }],
      related: new Map(),
      pages: new Map(),
      states,
      publications: [],
      depth: 'standard',
      gate: 'off',
    })
    expect(plan.requiredChanges).toEqual([
      expect.objectContaining({
        entityKey: METHOD.key,
        action: 'create',
        publication: {
          kind: 'sdk-reference',
          slug: 'sdk-reference',
          exists: false,
        },
      }),
    ])
    expect(plan.completionBlocked).toBe(false)
  })
})

describe('entityCheck (D10)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prisma.softwareBinding.findMany.mockResolvedValue([
      { id: 'b1', locator: 'packages/sdk/src/issues.ts' },
    ])
    prisma.softwareBindingLink.findMany.mockResolvedValue([
      { ownerId: 'm1', bindingId: 'b1' },
    ])
    prisma.softwareEntity.findMany.mockResolvedValue([
      { ...METHOD, updatedAt: 200n },
    ])
    prisma.softwareEntityRelation.findMany.mockResolvedValue([])
    prisma.docsPublication.findMany.mockResolvedValue([
      { kind: 'sdk-reference', slug: 'sdk-reference', subjectEntity: null },
    ])
    coverage.loadContractItems.mockResolvedValue(
      [...states].map(([entityKey, state]) => ({
        entityKey,
        kind: 'sdk-method',
        state,
      }))
    )
  })

  it('lists unrelated gaps without blocking once the affected entity has a draft', async () => {
    prisma.docsPage.findMany.mockResolvedValue([
      {
        id: 'pg_1',
        key: 'sdk/issues/create',
        unitKey: METHOD.key,
        updatedAt: 150n,
        revisions: [{ id: 'rev_draft' }],
      },
    ])
    const result = await entityCheck({
      tenantId: 'ten_1',
      projectId: 'prj_1',
      paths: ['packages/sdk/src/issues.ts', 'README.md'],
      depth: 'standard',
      gate: 'contracts',
      pages: [],
    })
    expect(result.affectedEntities).toEqual([
      {
        entityKey: METHOD.key,
        kind: 'sdk-method',
        name: 'issues.create',
        paths: ['packages/sdk/src/issues.ts'],
      },
    ])
    expect(result.requiredChanges).toEqual([
      expect.objectContaining({ entityKey: METHOD.key, satisfied: true }),
    ])
    expect(result.unrelatedGaps.count).toBe(4)
    expect(result.unrelatedGaps.items.map((gap) => gap.entityKey)).toContain(
      'sdk-method:packages/sdk/goals.list'
    )
    expect(result.completionBlocked).toBe(false)
    expect([...result.boundPaths]).toEqual(['packages/sdk/src/issues.ts'])
  })

  it('blocks completion under a gate while a required change has no draft', async () => {
    prisma.docsPage.findMany.mockResolvedValue([])
    const result = await entityCheck({
      tenantId: 'ten_1',
      projectId: 'prj_1',
      paths: ['packages/sdk/src/issues.ts'],
      depth: 'standard',
      gate: 'contracts',
      pages: [],
    })
    expect(result.completionBlocked).toBe(true)
  })
})

describe('outdatedDrafts (D05)', () => {
  it('flags a draft whose entity changed after it was written', async () => {
    prisma.softwareEntity.findMany.mockResolvedValue([
      { key: METHOD.key, updatedAt: 300n },
      { key: ENDPOINT.key, updatedAt: 100n },
    ])
    const outdated = await outdatedDrafts('ten_1', 'prj_1', [
      { id: 'rev_1', createdAt: 200n, page: { unitKey: METHOD.key } },
      { id: 'rev_2', createdAt: 200n, page: { unitKey: ENDPOINT.key } },
      { id: 'rev_3', createdAt: 200n, page: { unitKey: null } },
    ])
    expect([...outdated]).toEqual(['rev_1'])
  })
})
