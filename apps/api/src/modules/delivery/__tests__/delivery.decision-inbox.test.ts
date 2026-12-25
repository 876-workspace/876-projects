import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../db/index.js', () => ({ prisma: {} }))
vi.mock('../delivery.service.js', () => ({ resolveEnabledTenant: vi.fn() }))
vi.mock('../../projects/index.js', () => ({ retrieve: vi.fn() }))

const {
  decisionInboxQuerySchema,
  describeDecisionScope,
  describeDecisionAuthor,
} = await import('../delivery.decision-inbox.js')

describe('decision inbox status filter', () => {
  it('parses a comma-separated list and rejects unknown statuses', () => {
    expect(
      decisionInboxQuerySchema.parse({ status: 'accepted, superseded' }).status
    ).toEqual(['accepted', 'superseded'])
    expect(() => decisionInboxQuerySchema.parse({ status: 'bogus' })).toThrow()
  })
})
