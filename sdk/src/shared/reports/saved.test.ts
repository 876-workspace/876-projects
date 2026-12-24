import { describe, expect, it } from 'vitest'

import {
  savedReportCreateParamsSchema,
  savedReportSchema,
  savedReportUpdateParamsSchema,
} from './saved.js'

const config = { period: { key: 'this-month' as const } }

function valid(overrides: Record<string, unknown> = {}) {
  return {
    object: 'saved-report',
    id: 'srpt_abc123',
    name: 'June sales review',
    description: null,
    baseReportKey: 'sales-by-customer',
    baseReportVersion: 1,
    config,
    visibility: 'private',
    createdAt: 1_700_000_000,
    updatedAt: 1_700_000_000,
    ...overrides,
  }
}

describe('savedReportSchema', () => {
  it('rejects a name longer than 120 characters', () =>
    expect(() =>
      savedReportSchema.parse(valid({ name: 'n'.repeat(121) }))
    ).toThrow())

  it('rejects a description longer than 500 characters', () =>
    expect(() =>
      savedReportSchema.parse(valid({ description: 'd'.repeat(501) }))
    ).toThrow())

  it('rejects a non-kebab base report key', () =>
    expect(() =>
      savedReportSchema.parse(valid({ baseReportKey: 'Sales!' }))
    ).toThrow())

  it('rejects an invalid embedded report query', () =>
    expect(() =>
      savedReportSchema.parse(valid({ config: { period: { key: 'nope' } } }))
    ).toThrow())
})

describe('savedReportCreateParamsSchema', () => {
  it('defaults visibility to private', () =>
    expect(
      savedReportCreateParamsSchema.parse({
        name: 'Review',
        baseReportKey: 'sales-by-customer',
        baseReportVersion: 1,
        config,
      }).visibility
    ).toBe('private'))

  it('trims the name', () =>
    expect(
      savedReportCreateParamsSchema.parse({
        name: '  Review  ',
        baseReportKey: 'sales-by-customer',
        baseReportVersion: 1,
        config,
      }).name
    ).toBe('Review'))

  it('rejects a blank name', () =>
    expect(() =>
      savedReportCreateParamsSchema.parse({
        name: '   ',
        baseReportKey: 'sales-by-customer',
        baseReportVersion: 1,
        config,
      })
    ).toThrow())
})

describe('savedReportUpdateParamsSchema', () => {
  it('rejects an empty update', () =>
    expect(() => savedReportUpdateParamsSchema.parse({})).toThrow())

  it('rejects changing the base report key', () =>
    expect(() =>
      savedReportUpdateParamsSchema.parse({
        baseReportKey: 'sales-by-item',
      } as unknown as Record<string, unknown>)
    ).toThrow())
})
