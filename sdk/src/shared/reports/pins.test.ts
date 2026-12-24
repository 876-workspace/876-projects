import { describe, expect, it } from 'vitest'

import { reportPinCreateParamsSchema, reportPinSchema } from './pins.js'

describe('reportPinSchema', () => {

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

  it('rejects an empty ref', () =>
    expect(() =>
      reportPinCreateParamsSchema.parse({ refType: 'system', ref: '' })
    ).toThrow())
})
