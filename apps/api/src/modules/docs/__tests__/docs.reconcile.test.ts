import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ changes: vi.fn(), pages: vi.fn() }))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    repositoryChange: { findMany: mocks.changes },
    docsPage: { findMany: mocks.pages },
  },
}))
import { evaluateRunDocs } from '../docs.reconcile.js'
beforeEach(() => {
  vi.clearAllMocks()
  mocks.changes.mockResolvedValue([
    { observedAt: 200n, changedPaths: [{ path: 'src/users.ts' }] },
  ])
  mocks.pages.mockResolvedValue([])
})
it('reports changed paths without a documentation unit', async () => {
  expect(await evaluateRunDocs('tenant', 'project', 'run')).toMatchObject({
    health: 'needs-attention',
    units: { covered: 0, missing: ['src/users.ts'], stale: [] },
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
        unitStatus: 'draft',
        sourceAnchors: [{ path: 'src/users.ts' }],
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
