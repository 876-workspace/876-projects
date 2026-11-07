import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  changes: vi.fn(),
  pages: vi.fn(),
  resolutions: vi.fn(),
  feature: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    repositoryChange: { findMany: mocks.changes },
    docsPage: { findMany: mocks.pages },
    docsProjectConfig: { findFirst: vi.fn(async () => null) },
  },
}))
vi.mock('../docs.requirements.repository.js', () => ({
  ownersForPaths: vi.fn(async () => []),
  resolutionsForRun: mocks.resolutions,
  runIsFeature: mocks.feature,
}))
import { evaluateRunDocs } from '../docs.reconcile.js'
beforeEach(() => {
  vi.clearAllMocks()
  mocks.changes.mockResolvedValue([
    { observedAt: 200n, changedPaths: [{ path: 'src/users.routes.ts' }] },
  ])
  mocks.pages.mockResolvedValue([])
  mocks.resolutions.mockResolvedValue(new Map())
  mocks.feature.mockResolvedValue(false)
})
it('reports changed paths without a documentation unit', async () => {
  expect(await evaluateRunDocs('tenant', 'project', 'run')).toMatchObject({
    health: 'needs-attention',
    units: { covered: 0, missing: ['src/users.routes.ts'], stale: [] },
  })
})
it('treats informational-only gaps as clean and open behaviour/contract gaps as debt', async () => {
  mocks.changes.mockResolvedValue([
    { observedAt: 200n, changedPaths: [{ path: 'src/lib/helpers.ts' }] },
  ])
  expect(await evaluateRunDocs('tenant', 'project', 'run')).toMatchObject({
    health: 'clean',
    debt: { contract: [], behaviour: [] },
  })
  mocks.changes.mockResolvedValue([
    {
      observedAt: 200n,
      changedPaths: [
        { path: 'src/users.routes.ts' },
        { path: 'src/late-fees.ts' },
      ],
    },
  ])
  const open = await evaluateRunDocs('tenant', 'project', 'run')
  expect(open.health).toBe('needs-attention')
  expect(open.debt).toEqual({
    contract: ['http-route:endpoint:./users'],
    behaviour: ['business-rule:business-rule:./late-fees'],
    oldestObservedAt: 200,
  })
  mocks.resolutions.mockResolvedValue(
    new Map([
      ['http-route:endpoint:./users', 'ignored for contracts'],
      [
        'business-rule:business-rule:./late-fees',
        'Specific reason that is long enough.',
      ],
    ])
  )
  expect(
    (await evaluateRunDocs('tenant', 'project', 'run')).debt
  ).toMatchObject({
    contract: ['http-route:endpoint:./users'],
    behaviour: [],
  })
})
it.each([
  [100n, 'needs-attention', ['endpoint:api/users']],
  [300n, 'clean', []],
])(
  'checks publication freshness against stored change evidence',
  async (updatedAt, health, stale) => {
    mocks.pages.mockResolvedValue([
      {
        id: 'page',
        entityId: 'entity',
        unitKey: 'endpoint:api/users',
        unitKind: 'endpoint',
        unitStatus: 'draft',
        sourceAnchors: [{ path: 'src/users.routes.ts' }],
        publishedRevisionId: 'revision',
        updatedAt,
      },
    ])
    expect(await evaluateRunDocs('tenant', 'project', 'run')).toMatchObject({
      health,
      units: { covered: 1, missing: [], stale },
      evidence: [{ pageId: 'page', docsRevisionId: 'revision' }],
    })
  }
)
