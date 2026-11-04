import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.js'

const baseUrl = 'https://billing.example.test'

function createPreference(overrides: Record<string, unknown> = {}) {
  return {
    object: 'document-preference' as const,
    documentType: 'invoice' as const,
    customerNote: 'Thank you for your business.',
    termsAndConditions:
      'Payment is due according to the payment terms shown on this invoice.',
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

describe('document preferences resource', () => {
  it('lists the shared document defaults', async () => {
    const list = {
      object: 'list' as const,
      data: [
        createPreference(),
        createPreference({
          documentType: 'credit-note',
          termsAndConditions: null,
          updatedAt: null,
        }),
      ],
      has_more: false,
      total_count: 2,
      url: '/api/v1/document-preferences',
    }
    const { client, fetch } = clientFor({ data: list, error: null })

    const result = await client.documentPreferences.list()

    expect(result).toEqual({ data: list, error: null })
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      `${baseUrl}/api/v1/document-preferences`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('patches one kebab-case document type with the exact body', async () => {
    const preference = createPreference({
      documentType: 'sales-receipt',
      customerNote: 'Thanks!',
      termsAndConditions: null,
    })
    const { client, fetch } = clientFor({ data: preference, error: null })

    const result = await client.documentPreferences.update('sales-receipt', {
      customerNote: 'Thanks!',
      termsAndConditions: null,
    })

    expect(result).toEqual({ data: preference, error: null })
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      `${baseUrl}/api/v1/document-preferences/sales-receipt`,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({
          customerNote: 'Thanks!',
          termsAndConditions: null,
        }),
      })
    )
  })

  it('rejects a response with an unknown document type', async () => {
    const { client } = clientFor({
      data: createPreference({ documentType: 'SALES_ORDER' }),
      error: null,
    })

    const result = await client.documentPreferences.update('invoice', {
      customerNote: 'Hi',
    })

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('propagates a validation error value', async () => {
    const error = {
      code: 'validation/invalid-request',
      message: 'The request body or parameters failed validation.',
    }
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(Response.json({ data: null, error }, { status: 422 }))
    const client = create876Client({ baseUrl, fetch })

    const result = await client.documentPreferences.update('quote', {
      customerNote: 'a'.repeat(5001),
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual(expect.objectContaining(error))
  })
})
