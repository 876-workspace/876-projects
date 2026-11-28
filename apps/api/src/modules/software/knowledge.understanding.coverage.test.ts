import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const empty = () => vi.fn(async () => [])
  return {
    prisma: {
      softwareStatement: { findMany: vi.fn(), groupBy: vi.fn() },
      softwareExample: { findMany: empty() },
      softwareSetting: { findUnique: vi.fn(async () => null) },
      softwareEntityRelation: { findMany: empty() },
      decisionReference: { findMany: empty() },
      softwareEntityLink: { findMany: empty() },
      docsPage: { findMany: empty() },
      behaviourChange: { findMany: empty() },
      decision: { findMany: empty() },
      issue: { findMany: empty() },
      verification: { findMany: vi.fn() },
      softwareBindingLink: { findMany: empty() },
    },
  }
})

vi.mock('../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('./knowledge.actor.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./knowledge.actor.js')>()),
  resolveProjectScope: vi.fn(async () => ({
    error: null,
    scope: { tenantId: 'ten_1', projectId: 'prj_1' },
  })),
  resolveEntity: vi.fn(async () => ({ id: 'ent_1' })),
  hiddenProjectIds: vi.fn(async () => []),
}))
vi.mock('./knowledge.parts.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./knowledge.parts.js')>()),
  lifecycleOf: vi.fn(async () => null),
}))

const { entityUnderstanding } = await import('./knowledge.understanding.js')

const statement = (n: number) => ({
  id: `st_${n}`,
  projectId: 'prj_1',
  entityId: 'ent_1',
  key: `k${n}`,
  kind: 'rule',
  title: `S${n}`,
  statement: 'x',
  why: null,
  scope: 'entity',
  intent: 'agreed',
  observed: 'matches',
  observedText: null,
  observedCommit: null,
  risk: null,
  question: null,
  recommendedAnswer: null,
  answeredByUserId: null,
  answeredAt: null,
  reviewedByUserId: n > 100 ? 'usr_1' : null,
  reviewedAt: n > 100 ? 5n : null,
  decisionId: null,
  issueId: null,
  revision: 1,
  createdAt: 1n,
  updatedAt: 1n,
})

describe('entityUnderstanding coverage past the statement cap', () => {
  beforeEach(() => {
    const rows = Array.from({ length: 150 }, (_, i) => statement(i + 1))
    mocks.prisma.softwareStatement.findMany.mockImplementation(
      async (args: { take?: number }) =>
        args.take ? rows.slice(0, args.take) : rows
    )
    mocks.prisma.softwareStatement.groupBy.mockResolvedValue([
      { intent: 'agreed', observed: 'matches', _count: { _all: 150 } },
    ])
    mocks.prisma.verification.findMany.mockResolvedValue(
      // Passed after every change; only statements 101..150 are beyond the page.
      rows.slice(100).map((row) => ({
        subjectId: row.id,
        status: 'passed',
        createdAt: 9n,
        verifiedAt: 9n,
      }))
    )
  })

  it('counts verified and reviewed over all statements, not the first 100', async () => {
    const res = await entityUnderstanding(
      { kind: 'service', userId: null, executionId: null } as never,
      'org_1',
      'prj_1',
      'ent_1'
    )
    expect(res.error).toBeNull()
    expect(res.data?.statements).toHaveLength(100)
    expect(res.data?.truncated).toBe(true)
    expect(res.data?.coverage.statements).toBe(150)
    expect(res.data?.coverage.verified).toBe(50)
    expect(res.data?.coverage.reviewed).toBe(50)
  })
})
