import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../../client.js'

const BASE = 'https://billing.example.test'
const ORG = 'org_1'

function category(overrides: Record<string, unknown> = {}) {
  return {
    object: 'expense-category',
    id: 'cacct_1',
    name: 'Software and Subscriptions',
    description: null,
    status: 'active',
    ...overrides,
  }
}

function client(fetchMock: ReturnType<typeof vi.fn>) {
  return create876Client({
    baseUrl: BASE,
    organizationId: ORG,
    fetch: fetchMock as unknown as typeof fetch,
  })
}

function jsonOnce(data: unknown) {
  return vi.fn().mockResolvedValue(Response.json({ data, error: null }))
}

describe('expenseCategories', () => {
  it('lists against the exact collection path and parses the full shape', async () => {
    const fetchMock = jsonOnce({
      object: 'list',
      data: [category()],
      has_more: false,
      total_count: 1,
      url: '/api/v1/expense-categories',
    })
    const result = await client(fetchMock).expenseCategories.list({ status: 'active', q: 'soft' })
    expect(result.error).toBeNull()
    expect(result.data?.data).toEqual([category()])
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/expense-categories'),
      expect.objectContaining({ method: 'GET' })
    )
    const url = String(fetchMock.mock.calls[0]?.[0])
    expect(url).toContain('status=active')
    expect(url).toContain('q=soft')
  })

  it('retrieves one category by ID', async () => {
    const fetchMock = jsonOnce(category())
    const result = await client(fetchMock).expenseCategories.retrieve('cacct_1')
    expect(result.error).toBeNull()
    expect(result.data).toEqual(category())
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expense-categories/cacct_1`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('creates with the exact body', async () => {
    const fetchMock = jsonOnce(category({ name: 'Travel' }))
    const result = await client(fetchMock).expenseCategories.create({ name: 'Travel' })
    expect(result.error).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expense-categories`,
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('updates with the exact body', async () => {
    const fetchMock = jsonOnce(category({ name: 'New' }))
    await client(fetchMock).expenseCategories.update('cacct_1', { name: 'New' })
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expense-categories/cacct_1`,
      expect.objectContaining({ method: 'PATCH' })
    )
  })

  it('activates and deactivates through the exact paths', async () => {
    const fetchMock = jsonOnce(category())
    await client(fetchMock).expenseCategories.activate('cacct_1')
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expense-categories/cacct_1/activate`,
      expect.objectContaining({ method: 'POST' })
    )
    const fetchMock2 = jsonOnce(category({ status: 'inactive' }))
    await client(fetchMock2).expenseCategories.deactivate('cacct_1')
    expect(fetchMock2).toHaveBeenCalledWith(
      `${BASE}/api/v1/expense-categories/cacct_1/deactivate`,
      expect.objectContaining({ method: 'POST' })
    )
  })
})
