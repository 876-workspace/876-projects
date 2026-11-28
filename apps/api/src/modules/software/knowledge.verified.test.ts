import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  verificationFindMany: vi.fn(),
  bindingFindMany: vi.fn(),
}))
vi.mock('../../db/index.js', () => ({
  prisma: {
    verification: { findMany: mocks.verificationFindMany },
    softwareBindingLink: { findMany: mocks.bindingFindMany },
  },
}))

import { verifiedStatementIds } from './knowledge.statements.js'

const row = { id: 'swstmt_1', updatedAt: 100n }
const proof = (status: string, at: bigint) => ({
  subjectId: 'swstmt_1',
  status,
  createdAt: at,
  verifiedAt: null,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.bindingFindMany.mockResolvedValue([])
})

describe('verifiedStatementIds: the latest result decides', () => {
  it('is verified when the latest result passed after the last edit', async () => {
    mocks.verificationFindMany.mockResolvedValue([
      proof('failed', 110n),
      proof('passed', 120n),
    ])
    expect((await verifiedStatementIds('ten_1', [row])).has('swstmt_1')).toBe(
      true
    )
  })

  it('a newer failure removes the proof', async () => {
    mocks.verificationFindMany.mockResolvedValue([
      proof('passed', 110n),
      proof('failed', 120n),
    ])
    expect((await verifiedStatementIds('ten_1', [row])).has('swstmt_1')).toBe(
      false
    )
  })

  it('a failure at the same time as a pass wins, and an old pass before the edit does not count', async () => {
    mocks.verificationFindMany.mockResolvedValue([
      proof('passed', 120n),
      proof('failed', 120n),
    ])
    expect((await verifiedStatementIds('ten_1', [row])).size).toBe(0)
    mocks.verificationFindMany.mockResolvedValue([proof('passed', 90n)])
    expect((await verifiedStatementIds('ten_1', [row])).size).toBe(0)
  })
})
