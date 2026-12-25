import { afterEach, describe, expect, it, vi } from 'vitest'
import { setProvidersForTest } from '../../../providers/index.js'
import { customersBilling, customersStorage } from '../provider-capabilities.js'

describe('Customers provider capability boundaries', () => {
  afterEach(() => {
    setProvidersForTest()
  })

  it('returns an empty billing client when local billing lacks Customers operations', () => {
    setProvidersForTest({
      billing: {
        createClient: () => ({ invoices: {} }),
      } as never,
    })
    expect(customersBilling.createClient()).toEqual({})
  })

  it('returns undefined storage when provider lacks agreement verification and retention', () => {
    setProvidersForTest({
      storage: {
        createClient: () => ({
          files: { retrieve: vi.fn(), createReadUrl: vi.fn() },
          uploads: { create: vi.fn(), complete: vi.fn() },
        }),
      } as never,
    })
    expect(customersStorage()).toBeUndefined()
  })

  it('returns storage client when agreement verification and retention are supported', () => {
    const adapter = {
      files: {
        retrieve: vi.fn(),
        createReadUrl: vi.fn(),
        verifyAgreement: vi.fn(),
        retainAgreement: vi.fn(),
      },
      uploads: { create: vi.fn(), complete: vi.fn() },
      resourceLinks: { create: vi.fn(), list: vi.fn() },
    }
    setProvidersForTest({
      storage: {
        createClient: () => adapter,
      } as never,
    })
    expect(customersStorage()).toBe(adapter)
  })
})
