import { describe, expect, it } from 'vitest'

import {
  reportPinCreateParamsSchema,
  reportPinDeleteParamsSchema,
  reportPinSchema,
  REPORT_ROUTES,
} from './pins.js'

describe('reportPinSchema', () => {
  it('accepts a system pin', () =>
    expect(
      reportPinSchema.parse({
        object: 'report-pin',
        refType: 'system',
        ref: 'sales-by-customer',
        createdAt: 1_700_000_000,
      })
    ).toMatchObject({ object: 'report-pin', refType: 'system' }))

  it('accepts a saved pin', () =>
    expect(
      reportPinSchema.parse({
        object: 'report-pin',
        refType: 'saved',
        ref: 'srpt_abc123',
        createdAt: 0,
      })
    ).toMatchObject({ refType: 'saved', ref: 'srpt_abc123' }))

  it('rejects an unknown ref type', () =>
    expect(() =>
      reportPinSchema.parse({
        object: 'report-pin',
        refType: 'starred',
        ref: 'sales-by-customer',
        createdAt: 1,
      })
    ).toThrow())

  it('rejects a negative timestamp', () =>
    expect(() =>
      reportPinSchema.parse({
        object: 'report-pin',
        refType: 'system',
        ref: 'sales-by-customer',
        createdAt: -1,
      })
    ).toThrow())
})

describe('report pin params', () => {
  it('accepts create params', () =>
    expect(
      reportPinCreateParamsSchema.parse({
        refType: 'system',
        ref: 'sales-by-customer',
      })
    ).toEqual({ refType: 'system', ref: 'sales-by-customer' }))

  it('accepts delete params', () =>
    expect(
      reportPinDeleteParamsSchema.parse({ refType: 'saved', ref: 'srpt_1' })
    ).toEqual({ refType: 'saved', ref: 'srpt_1' }))

  it('rejects an empty ref', () =>
    expect(() =>
      reportPinCreateParamsSchema.parse({ refType: 'system', ref: '' })
    ).toThrow())
})

describe('REPORT_ROUTES', () => {
  it('exposes the standard catalog, run, pins, and saved paths', () => {
    expect(REPORT_ROUTES.catalog).toBe('/reports/catalog')
    expect(REPORT_ROUTES.run('sales-by-customer')).toBe(
      '/reports/sales-by-customer/run'
    )
    expect(REPORT_ROUTES.pins).toBe('/reports/pins')
    expect(REPORT_ROUTES.saved).toBe('/reports/saved')
    expect(REPORT_ROUTES.savedItem('srpt_1')).toBe('/reports/saved/srpt_1')
    expect(REPORT_ROUTES.savedRun('srpt_1')).toBe(
      '/reports/saved/srpt_1/run'
    )
  })
})
