import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  valueCreate: vi.fn(),
  valueDelete: vi.fn(),
  auditCreate: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
      fn({
        preferenceValue: {
          findUnique: mocks.findUnique,
          create: mocks.valueCreate,
          delete: mocks.valueDelete,
        },
        preferenceAudit: { create: mocks.auditCreate },
      }),
  },
}))

import * as repository from './preferences.repository.js'

const UUIDV7_HEX = /^[0-9a-f]{12}7[0-9a-f]{3}[89ab][0-9a-f]{15}$/

describe('preference record IDs', () => {
  beforeEach(() => vi.clearAllMocks())

  it('gives values and audits schema-checked, monotonically ordered UUIDv7 IDs', async () => {
    mocks.findUnique.mockResolvedValue(null)
    mocks.valueCreate.mockImplementation(async ({ data }) => ({
      ...data,
      revision: 1,
    }))
    const saved = await repository.upsertValue({
      organizationId: 'org_1',
      key: 'k',
      scopeType: 'organization',
      scopeId: 'org_1',
      value: 1,
      locked: false,
      updatedBy: 'user_1',
      actorUserId: 'user_1',
      actorAppId: null,
    })
    expect(saved.conflict).toBe(false)
    if (saved.conflict) throw new Error('unexpected conflict')
    const valueId = saved.value.id
    const auditId = mocks.auditCreate.mock.calls[0]![0].data.id as string
    expect(valueId).toMatch(/^pref_[0-9a-f]{32}$/)
    expect(valueId.slice(5)).toMatch(UUIDV7_HEX)
    expect(auditId).toMatch(/^prefaud_[0-9a-f]{32}$/)
    expect(auditId.slice(8)).toMatch(UUIDV7_HEX)

    mocks.findUnique.mockResolvedValue({
      value: 1,
      locked: false,
      revision: 1,
    })
    const removed = await repository.removeValue({
      organizationId: 'org_1',
      key: 'k',
      scopeType: 'organization',
      scopeId: 'org_1',
      actorUserId: 'user_1',
      actorAppId: null,
    })
    expect(removed).toEqual({ conflict: false, cleared: true })
    const clearId = mocks.auditCreate.mock.calls[1]![0].data.id as string
    expect(clearId).toMatch(/^prefaud_[0-9a-f]{32}$/)
    expect(clearId.slice(8)).toMatch(UUIDV7_HEX)
    expect(auditId < clearId).toBe(true)
  })
})
