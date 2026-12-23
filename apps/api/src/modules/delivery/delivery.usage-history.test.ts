import { describe, expect, it, vi } from 'vitest'

import { Prisma } from '../../db/generated/prisma/client.js'
import { readAccountTrends, readingChanged } from './delivery.usage-history.js'

const { sections } = vi.hoisted(() => ({ sections: vi.fn() }))
vi.mock('../../db/index.js', () => ({ prisma: {} }))
vi.mock('../../db/json-sections.js', () => ({ readSections: sections }))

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
    sections.mockResolvedValue({
      series: [
        {
          accountRef: 'account_1',
          harnessKey: 'claude',
          bucket: 'claude',
          windowKind: 'vendor-special',
          scopeModel: '',
          points: [
            [160, 33.125],
            [180, null],
          ],
        },
      ],
      leases: [
        { accountRef: 'account_2', machineId: 'machine', expiresAt: 300 },
      ],
    })
    const result = await readAccountTrends('tenant_1', ['account_1'], 200)
    expect(result.get('account_1')).toEqual({
      history: [
        {
          harnessKey: 'claude',
          bucket: 'claude',
          windowKind: 'vendor-special',
          scopeModel: null,
          points: [
            [160, 33.125],
            [180, null],
          ],
        },
      ],
      collector: null,
    })
    expect(result.get('account_2')?.collector).toEqual({
      machineId: 'machine',
      expiresAt: 300,
    })
  })
})
