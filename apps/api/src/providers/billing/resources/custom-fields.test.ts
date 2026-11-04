import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.js'
import {
  CUSTOM_FIELD_DATA_TYPES,
  CUSTOM_FIELD_RESOURCES,
} from '@876/projects/shared/billing/types/custom-field'

const baseUrl = 'https://billing.example.test'

function customField(overrides: Record<string, unknown> = {}) {
  return {
    object: 'custom-field',
    id: 'cfd_po',
    resource: 'invoice',
    key: 'po-number',
    label: 'PO number',
    dataType: 'text',
    helpText: null,
    required: false,
    isActive: true,
    defaultValue: null,
    showOnPdf: true,
    displayOrder: 0,
    options: [],
    createdAt: 1_789_000_000,
    updatedAt: 1_789_000_000,
    ...overrides,
  }
}

function listOf(data: unknown[]) {
  return {
    object: 'list',
    data,
    hasMore: false,
    totalCount: data.length,
    url: '/api/v1/custom-fields?resource=invoice',
  }
}

function clientReturning(data: unknown) {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockImplementation(async () => Response.json({ data, error: null }))
  return { fetchMock, client: create876Client({ baseUrl, fetch: fetchMock }) }
}

describe('custom fields client', () => {
  it('lists a resource fields through the resource query', async () => {
    const { fetchMock, client } = clientReturning(listOf([customField()]))

    const result = await client.customFields.list({ resource: 'invoice' })

    expect(result).toEqual({ data: listOf([customField()]), error: null })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/custom-fields?resource=invoice`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('creates a field with the typed payload', async () => {
    const created = customField({
      key: 'region',
      dataType: 'select',
      options: [
        {
          object: 'custom-field-option',
          id: 'cfo_north',
          label: 'North',
          value: 'north',
          displayOrder: 0,
          isActive: true,
        },
      ],
    })
    const { fetchMock, client } = clientReturning(created)
    const params = {
      resource: 'invoice' as const,
      key: 'region',
      label: 'Region',
      dataType: 'select' as const,
      options: [{ label: 'North', value: 'north' }],
    }

    const result = await client.customFields.create(params)

    expect(result).toEqual({ data: created, error: null })
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/custom-fields`,
      expect.objectContaining({ method: 'POST', body: JSON.stringify(params) })
    )
  })

  it('encodes the id when retrieving, updating, and deleting', async () => {
    const { fetchMock, client } = clientReturning(customField())

    await client.customFields.retrieve('cfd/po')
    await client.customFields.update('cfd/po', { label: 'Purchase order' })

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${baseUrl}/api/v1/custom-fields/cfd%2Fpo`,
      expect.objectContaining({ method: 'GET' })
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${baseUrl}/api/v1/custom-fields/cfd%2Fpo`,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ label: 'Purchase order' }),
      })
    )
  })

  it('returns the deletion tombstone', async () => {
    const tombstone = { object: 'custom-field', id: 'cfd_po', deleted: true }
    const { fetchMock, client } = clientReturning(tombstone)

    const result = await client.customFields.delete('cfd_po')

    expect(result).toEqual({ data: tombstone, error: null })
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/custom-fields/cfd_po`,
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('posts a reorder request', async () => {
    const { fetchMock, client } = clientReturning(listOf([customField()]))

    await client.customFields.reorder({ resource: 'invoice', ids: ['cfd_po'] })

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/custom-fields/reorder`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ resource: 'invoice', ids: ['cfd_po'] }),
      })
    )
  })

  it('reads and writes one record values', async () => {
    const values = {
      object: 'custom-field-values',
      resource: 'invoice',
      recordId: 'inv_1',
      values: { 'po-number': 'PO-1', freight: '12.50', tags: ['a'] },
    }
    const { fetchMock, client } = clientReturning(values)

    const read = await client.customFieldValues.list({
      resource: 'invoice',
      recordId: 'inv_1',
    })
    const written = await client.customFieldValues.update({
      resource: 'invoice',
      recordId: 'inv_1',
      values: { 'po-number': 'PO-1', region: null },
    })

    expect(read).toEqual({ data: values, error: null })
    expect(written).toEqual({ data: values, error: null })
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${baseUrl}/api/v1/custom-field-values?resource=invoice&recordId=inv_1`,
      expect.objectContaining({ method: 'GET' })
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${baseUrl}/api/v1/custom-field-values`,
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          resource: 'invoice',
          recordId: 'inv_1',
          values: { 'po-number': 'PO-1', region: null },
        }),
      })
    )
  })

  it('rejects a response with an unknown data type', async () => {
    const { client } = clientReturning(customField({ dataType: 'color' }))

    const result = await client.customFields.retrieve('cfd_po')

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('billing/invalid-response')
  })

  it('exports the shared resource and data-type lists', () => {
    expect(CUSTOM_FIELD_RESOURCES).toEqual([
      'customer',
      'item',
      'quote',
      'invoice',
      'sales-receipt',
      'payment',
      'credit-note',
      'expense',
    ])
    expect(CUSTOM_FIELD_DATA_TYPES).toHaveLength(13)
    expect(new Set(CUSTOM_FIELD_DATA_TYPES).size).toBe(13)
  })
})
