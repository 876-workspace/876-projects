import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.js'

const baseUrl = 'https://billing.example.test'

function createPaymentTerm(overrides: Record<string, unknown> = {}) {
  return {
    object: 'payment_term' as const,
    id: 'pterm_net30',
    name: 'Net 30',
    rule: 'NET_DAYS' as const,
    dueDays: 30,
    isDefault: false,
    isSystem: true,
    isActive: true,
    createdAt: 1_786_000_000,
    updatedAt: 1_786_000_000,
    ...overrides,
  }
}

function clientFor(payload: unknown) {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(Response.json(payload))
  return { client: create876Client({ baseUrl, fetch }), fetch }
}

describe('payment terms resource', () => {
  it('lists active terms without a status query by default', async () => {
    const list = {
      object: 'list' as const,
      data: [createPaymentTerm()],
      has_more: false,
      total_count: 1,
      url: '/api/v1/payment-terms',
    }
    const { client, fetch } = clientFor({ data: list, error: null })

    const result = await client.paymentTerms.list()

    expect(result).toEqual({ data: list, error: null })
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      `${baseUrl}/api/v1/payment-terms`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('passes the status filter as a query parameter', async () => {
    const { client, fetch } = clientFor({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/api/v1/payment-terms',
      },
      error: null,
    })

    await client.paymentTerms.list({ status: 'all' })

    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      `${baseUrl}/api/v1/payment-terms?status=all`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('patches an encoded term id with the exact body', async () => {
    const term = createPaymentTerm({ name: 'Thirty days' })
    const { client, fetch } = clientFor({ data: term, error: null })

    const result = await client.paymentTerms.update('pterm/a', {
      name: 'Thirty days',
      isActive: true,
    })

    expect(result).toEqual({ data: term, error: null })
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      `${baseUrl}/api/v1/payment-terms/pterm%2Fa`,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ name: 'Thirty days', isActive: true }),
      })
    )
  })

  it('sets the default through its action path', async () => {
    const term = createPaymentTerm({ isDefault: true })
    const { client, fetch } = clientFor({ data: term, error: null })

    const result = await client.paymentTerms.setDefault('pterm_net30')

    expect(result).toEqual({ data: term, error: null })
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      `${baseUrl}/api/v1/payment-terms/pterm_net30/set-default`,
      expect.objectContaining({ method: 'POST', body: '{}' })
    )
  })

  it('deletes a term and returns its tombstone', async () => {
    const tombstone = {
      object: 'payment_term' as const,
      id: 'pterm_net30',
      deleted: true as const,
    }
    const { client, fetch } = clientFor({ data: tombstone, error: null })

    const result = await client.paymentTerms.delete('pterm_net30')

    expect(result).toEqual({ data: tombstone, error: null })
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      `${baseUrl}/api/v1/payment-terms/pterm_net30`,
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('returns a registered conflict as an error value', async () => {
    const error = {
      code: 'billing/payment-term-in-use',
      message:
        'This payment term is in use and must be deactivated instead of deleted.',
    }
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(Response.json({ data: null, error }, { status: 409 }))
    const client = create876Client({ baseUrl, fetch })

    const result = await client.paymentTerms.delete('pterm_net30')

    expect(result.data).toBeNull()
    expect(result.error).toEqual(expect.objectContaining(error))
  })

  it('rejects a malformed term response', async () => {
    const { client } = clientFor({
      data: createPaymentTerm({ rule: 'NET_WHENEVER' }),
      error: null,
    })

    const result = await client.paymentTerms.update('pterm_net30', {
      name: 'Net 30',
    })

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })
})
