import { describe, expect, it, vi } from 'vitest'

import { Prisma } from '../../db/generated/prisma/client.js'
import { readAccountTrends, readingChanged } from './delivery.usage-history.js'

const { readings, leases } = vi.hoisted(() => ({
  readings: vi.fn(),
  leases: vi.fn(),
}))
vi.mock('../../db/index.js', () => ({
  prisma: {
    agentLimitReading: { findMany: readings },
    accountCollectionLease: { findMany: leases },
  },
}))

describe('decimal quota history', () => {
  it('keeps the one-point threshold when the previous percentage is a Decimal', () => {
    const previous = {
      state: 'available',
      cleared: false,
      resetsAt: null,
      usedPercent: new Prisma.Decimal('0.2'),
    }
    expect(readingChanged(previous, { ...previous, usedPercent: 1.2 })).toBe(
      true
    )
    expect(readingChanged(previous, { ...previous, usedPercent: 1.19 })).toBe(
      false
    )
    expect(readingChanged(previous, { ...previous, usedPercent: null })).toBe(
      true
    )
  })

  it('returns numeric chart points and preserves the null marker', async () => {
    const window = {
      accountRef: 'account_1',
      harnessKey: 'claude',
      bucket: 'claude',
      windowKind: 'vendor-special',
      scopeModel: '',
    }
    readings.mockResolvedValue([
      {
        ...window,
        observedAt: 160n,
        usedPercent: new Prisma.Decimal('33.125'),
      },
      { ...window, observedAt: 180n, usedPercent: null },
    ])
    leases.mockResolvedValue([])
    const result = await readAccountTrends('tenant_1', ['account_1'], 200)
    expect(result.get('account_1')?.history[0]?.points).toEqual([
      [160, 33.125],
      [180, null],
    ])
  })
})
