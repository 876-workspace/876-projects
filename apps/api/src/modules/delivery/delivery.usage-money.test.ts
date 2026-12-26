import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../db/generated/prisma/client.js'

vi.mock('../../db/index.js', () => ({ prisma: {} }))

import {
  addMoney,
  apiValueOf,
  cacheSavingsOf,
  cashOf,
  moneyOf,
  ratesFor,
  type PriceBook,
  type PricedRecord,
  type PricingRow,
} from './delivery.usage-money.js'

const decimal = (value: number | string) => new Prisma.Decimal(value)

function priceRow(overrides: Partial<PricingRow> = {}): PricingRow {
  return {
    id: 'aimrp_1',
    modelKey: 'model',
    routeKey: 'direct:maker',
    providerKey: 'maker',
    serviceTier: null,
    pricingRules: [],
    reasoningPerMillion: decimal(99),
    inputPerMillion: decimal(2),
    outputPerMillion: decimal(10),
    cachedInputPerMillion: decimal('0.1'),
    cacheWritePerMillion: decimal('2.5'),
    cacheWrite1hPerMillion: decimal(4),
    webSearchPerRequest: null,
    derivedRates: [],
    currency: 'USD',
    effectiveFrom: 0n,
    effectiveTo: null,
    sourceKey: 'models-dev',
    createdAt: 0n,
    ...overrides,
  }
}

/** The worked example of the Brief: 100 tokens of plain input, and every kind of cache. */
function record(overrides: Partial<PricedRecord> = {}): PricedRecord {
  return {
    executionId: 'ex',
    modelKey: 'model',
    grain: 'request',
    speed: null,
    funding: 'subscription',
    observedAt: 1_000n,
    inputTokens: 13_100,
    cachedInputTokens: 10_000,
    cacheWrite5mTokens: 1_000,
    cacheWrite1hTokens: 2_000,
    outputTokens: 500,
    webSearchRequests: null,
    billedCost: null,
    billedCurrency: null,
    ...overrides,
  }
}

const book = (
  rows: PricingRow[],
  launchSpeed: 'fast' | null = null
): PriceBook => ({ rowsFor: () => rows, launchSpeed: () => launchSpeed })

const valueOf = (row: PricedRecord, prices: PriceBook) =>
  apiValueOf(row, ratesFor(row, prices))?.toString() ?? null

describe('the value of a request', () => {
  it('charges each kind of token once at its own rate', () => {
    const rates = ratesFor(record(), book([priceRow()]))!
    expect(apiValueOf(record(), rates)?.toString()).toBe('0.0167')
    expect(cacheSavingsOf(record(), rates).toString()).toBe('0.0145')
  })

  it('has the value of the recorded Claude session', () => {
    const { 'claude-subagents': session } = JSON.parse(
      readFileSync(
        join(
          import.meta.dirname,
          '../../../../../cli/src/daemon/__fixtures__/usage-sessions/expected.json'
        ),
        'utf8'
      )
    )
    const worth = (
      totals: Record<string, number | string>,
      model: string
    ): string | null => {
      const prices = session.pricesPerMillionUsd[model]
      return valueOf(
        record({
          grain: 'session-total',
          inputTokens: Number(totals.input),
          cachedInputTokens: Number(totals.cacheRead),
          cacheWrite5mTokens: Number(totals.cacheWrite5m),
          cacheWrite1hTokens: Number(totals.cacheWrite1h),
          outputTokens: Number(totals.output),
        }),
        book([
          priceRow({
            inputPerMillion: decimal(prices.input),
            outputPerMillion: decimal(prices.output),
            cachedInputPerMillion: decimal(prices.cacheRead),
            cacheWritePerMillion: decimal(prices.write5m),
            cacheWrite1hPerMillion: decimal(prices.write1h),
          }),
        ])
      )
    }
    expect(worth(session.main, 'claude-opus-5-5')).toBe('2.7825046')
    for (const file of Object.values<Record<string, string>>(session.subagents))
      expect(worth(file, 'claude-sonnet-5-5')).toBe(file.apiValueUsd)
  })

  it('uses a context tier only above its limit, and only for one request', () => {
    const tiered = book([
      priceRow({
        pricingRules: [
          { type: 'context', above: 200_000, input: '4', cacheWrite1h: '8' },
          { type: 'context', above: 500_000, input: '6' },
        ],
      }),
    ])
    const input = (inputTokens: number, grain = 'request') =>
      ratesFor(record({ inputTokens, grain }), tiered)?.input.toString()
    expect(input(199_999)).toBe('2')
    expect(input(200_000)).toBe('2')
    expect(input(200_001)).toBe('4')
    expect(input(500_001)).toBe('6')
    expect(input(900_000, 'session-total')).toBe('2')
    expect(input(900_000, 'turn')).toBe('2')
    const rates = ratesFor(record({ inputTokens: 300_000 }), tiered)!
    expect(rates.cacheWrite1h.toString()).toBe('8')
    expect(rates.output.toString()).toBe('10')
  })

  it('takes the speed of the record before the one the launch chose', () => {
    const rows = [
      priceRow(),
      priceRow({
        id: 'fast',
        serviceTier: 'fast',
        inputPerMillion: decimal(12),
      }),
    ]
    const used = (speed: string | null, launch: 'fast' | null) =>
      ratesFor(record({ speed }), book(rows, launch))?.pricingId
    expect(used('fast', null)).toBe('fast')
    expect(used(null, 'fast')).toBe('fast')
    expect(used('standard', 'fast')).toBe('aimrp_1')
    expect(used(null, null)).toBe('aimrp_1')
  })

  it('uses the price of the time of the request', () => {
    const prices = book([
      priceRow({ effectiveTo: 2_000n }),
      priceRow({ id: 'later', effectiveFrom: 2_000n }),
    ])
    const used = (observedAt: bigint) =>
      ratesFor(record({ observedAt }), prices)?.pricingId
    expect(used(1_999n)).toBe('aimrp_1')
    expect(used(2_000n)).toBe('later')
  })

  it('takes the five-minute rate when a model has no one-hour rate', () => {
    const row = priceRow({ cacheWrite1hPerMillion: null })
    expect(ratesFor(record(), book([row]))?.cacheWrite1h.toString()).toBe('2.5')
  })
})

describe('what was paid', () => {
  const state = (overrides: Partial<PricedRecord>, price: string | null) =>
    cashOf(
      record(overrides),
      price === null ? null : decimal(price),
      price === null ? null : 'USD'
    )

  it('follows the funding, and is never 0 when it is not known', () => {
    expect(state({ funding: 'subscription' }, '0.0167')).toEqual({
      state: 'none',
    })
    expect(state({ funding: 'api' }, '0.0167')).toMatchObject({
      state: 'estimated',
      currency: 'USD',
    })
    expect(
      state({ funding: 'gateway', billedCost: decimal('0.0171') }, '0.0167')
    ).toEqual({
      state: 'billed',
      amount: decimal('0.0171'),
      currency: 'USD',
    })
    expect(state({ funding: 'unknown' }, '0.0167')).toEqual({
      state: 'unknown',
    })
    expect(state({ funding: 'api' }, null)).toEqual({ state: 'unknown' })
  })

  it('estimates a gateway by its own price and the value by the maker’s', () => {
    const money = moneyOf(record({ funding: 'gateway' }), {
      api: book([priceRow()]),
      paid: book([priceRow({ outputPerMillion: decimal(20) })]),
    })
    expect(money.apiValue?.toString()).toBe('0.0167')
    expect(money.cash).toMatchObject({ state: 'estimated' })
    expect('amount' in money.cash && money.cash.amount.toString()).toBe(
      '0.0217'
    )
  })
})

describe('the money of a group', () => {
  const prices = book([priceRow()])
  const money = (
    overrides: Partial<PricedRecord>,
    books = { api: prices, paid: prices }
  ) => moneyOf(record(overrides), books)

  it('adds what is known and counts what is not', () => {
    const total = addMoney([
      money({}),
      money({ outputTokens: null }),
      money({ funding: 'unknown' }),
      money({ funding: 'api' }),
    ])
    expect(total.apiValue?.toString()).toBe('0.0501')
    expect(total.cash?.toString()).toBe('0.0167')
    expect(total).toMatchObject({
      currency: 'USD',
      cashState: 'estimated',
      unpricedRequests: 1,
      unknownFundingRequests: 1,
    })
  })

  it('keeps a billed and an estimated amount apart in the state', () => {
    const bill = { funding: 'gateway', billedCost: decimal(1) }
    expect(addMoney([money(bill)]).cashState).toBe('billed')
    expect(addMoney([money(bill), money({ funding: 'api' })]).cashState).toBe(
      'mixed'
    )
    expect(addMoney([money({}), money(bill)]).cashState).toBe('billed')
    expect(addMoney([])).toMatchObject({ cash: null, cashState: 'unknown' })
  })

  it('does not add two currencies', () => {
    const euro = book([priceRow({ currency: 'EUR' })])
    const total = addMoney([
      money({ funding: 'api' }),
      money({ funding: 'api' }, { api: euro, paid: euro }),
    ])
    expect(total).toMatchObject({
      apiValue: null,
      currency: null,
      cash: null,
      cashState: 'mixed',
    })
  })

  it('prices web searches, or says that their price is missing', () => {
    const searches = { webSearchRequests: 3 }
    const without = addMoney([money(searches)])
    expect(without.apiValue?.toString()).toBe('0.0167')
    expect(without.missingRates).toEqual(['web-search'])
    const priced = book([priceRow({ webSearchPerRequest: decimal('0.01') })])
    const total = addMoney([money(searches, { api: priced, paid: priced })])
    expect(total.apiValue?.toString()).toBe('0.0467')
    expect(total.missingRates).toEqual([])
  })
})
