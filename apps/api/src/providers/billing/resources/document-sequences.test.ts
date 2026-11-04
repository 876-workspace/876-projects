import { describe, expect, it, vi } from 'vitest'
import { create876Client } from '../client.js'
const sequence = {
  object: 'document-sequence',
  documentType: 'INVOICE',
  prefix: 'INV',
  nextNumber: 42,
  preview: 'INV-000042',
}
describe('document sequences client', () => {
  it('lists typed sequences', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: {
          object: 'list',
          data: [sequence],
          hasMore: false,
          totalCount: 1,
          url: '/api/v1/document-sequences',
        },
        error: null,
      })
    )
    const result = await create876Client({
      baseUrl: 'https://billing.example.test',
      fetch: fetchMock,
    }).documentSequences.list()
    expect(result.data?.data).toEqual([sequence])
    expect(fetchMock).toHaveBeenCalledWith(
      'https://billing.example.test/api/v1/document-sequences',
      expect.objectContaining({ method: 'GET' })
    )
  })
  it('updates the selected type with the typed payload', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ data: sequence, error: null }))
    const result = await create876Client({
      baseUrl: 'https://billing.example.test',
      fetch: fetchMock,
    }).documentSequences.update('INVOICE', { prefix: 'INV', nextNumber: 42 })
    expect(result.data).toEqual(sequence)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://billing.example.test/api/v1/document-sequences/INVOICE',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ prefix: 'INV', nextNumber: 42 }),
      })
    )
  })
  it('rejects an invalid response without leaking it as data', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ data: { ...sequence, nextNumber: '42' }, error: null })
      )
    const result = await create876Client({
      baseUrl: 'https://billing.example.test',
      fetch: fetchMock,
    }).documentSequences.update('INVOICE', { nextNumber: 42 })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('billing/invalid-response')
  })
})
