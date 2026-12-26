import { describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../db/generated/prisma/client.js'

vi.mock('../../db/index.js', () => ({ prisma: {} }))

import {
  billedPeriodAt,
  shareOfPeriods,
  type SharedSubscription,
} from './delivery.usage-share.js'

const decimal = (value: number) => new Prisma.Decimal(value)
const at = (date: string) => BigInt(Date.parse(`${date}Z`) / 1000)
const day = (seconds: number) =>
  new Date(seconds * 1000).toISOString().slice(0, 10)

function plan(overrides: Partial<SharedSubscription> = {}): SharedSubscription {
  const startedAt = at('2026-01-31T15:00:00')
  return {
    id: 'sub_1',
    planName: 'Claude Max',
    startedAt,
    renewsAt: null,
    renew: true,
    cancelledAt: null,
    terms: [
      {
        // Entered long after it began.
        changedAt: at('2026-03-10T00:00:00'),
        priceAmount: decimal(100),
        currency: 'USD',
        period: 'month',
        startedAt,
      },
    ],
    ...overrides,
  }
}

const periodAt = (subscription: SharedSubscription, date: string) => {
  const period = billedPeriodAt([subscription], at(date))
  return period && [day(period.start), day(period.end), Number(period.price)]
}

describe('billed periods', () => {
  it('starts on the day of the month, or on the last day of a shorter one', () => {
    expect(periodAt(plan(), '2026-01-31T01:00:00')).toEqual([
      '2026-01-31',
      '2026-02-28',
      100,
    ])
    expect(periodAt(plan(), '2026-02-28T00:00:00')).toEqual([
      '2026-02-28',
      '2026-03-31',
      100,
    ])
    expect(periodAt(plan(), '2027-01-30T23:59:59')).toEqual([
      '2026-12-31',
      '2027-01-31',
      100,
    ])
    expect(periodAt(plan(), '2026-01-30T23:59:59')).toBeNull()
  })

  it('charges a changed price from the next period', () => {
    const first = plan().terms[0]!
    const changed = plan({
      terms: [
        first,
        {
          ...first,
          changedAt: at('2026-04-10T00:00:00'),
          priceAmount: decimal(200),
        },
      ],
    })
    expect(periodAt(changed, '2026-04-20T00:00:00')?.[2]).toBe(100)
    expect(periodAt(changed, '2026-05-01T00:00:00')?.[2]).toBe(200)
  })

  it('ends with a cancelled subscription', () => {
    const cancelled = plan({ cancelledAt: at('2026-02-10T12:00:00') })
    expect(periodAt(cancelled, '2026-02-10T20:00:00')).not.toBeNull()
    expect(periodAt(cancelled, '2026-02-11T00:00:00')).toBeNull()
  })
})

describe('the share of a plan', () => {
  const use = (
    date: string,
    work: number,
    account: number,
    currency = 'USD'
  ) => ({
    period: {
      ...billedPeriodAt([plan()], at(date))!,
      currency,
    },
    work: decimal(work),
    account: decimal(account),
  })

  it('divides each period by what the account used in it', () => {
    expect(
      shareOfPeriods([use('2026-02-01T00:00:00', 40, 800)])?.amount.toString()
    ).toBe('5')
    expect(
      shareOfPeriods([
        use('2026-02-01T00:00:00', 40, 800),
        use('2026-03-05T00:00:00', 10, 100),
      ])?.amount.toString()
    ).toBe('15')
  })

  it('is unknown when the account used nothing, or prices differ in currency', () => {
    expect(shareOfPeriods([])).toBeNull()
    expect(shareOfPeriods([use('2026-02-01T00:00:00', 0, 0)])).toBeNull()
    expect(
      shareOfPeriods([
        use('2026-02-01T00:00:00', 1, 2),
        use('2026-03-05T00:00:00', 1, 2, 'EUR'),
      ])
    ).toBeNull()
  })
})
