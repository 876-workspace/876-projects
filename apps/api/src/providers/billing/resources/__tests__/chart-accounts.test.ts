import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../../client.js'

const BASE = 'https://billing.example.test'
const ORG = 'org_1'

function chartAccount(overrides: Record<string, unknown> = {}) {
  return {
    object: 'chart-account',
    id: 'ca_office',
    tenantId: 'ten_1',
    code: '6100',
    name: 'Office Supplies',
    description: null,
    classification: 'EXPENSE',
    type: 'EXPENSE',
    detailType: null,
    parentId: null,
    isContra: false,
    systemRole: null,
    isSystemAccount: false,
    isUserCreated: true,
    status: 'ACTIVE',
    postingPolicy: 'POSTABLE',
    currency: null,
    showOnDashboard: false,
    exposeToInvoiceExpenses: true,
    exposeToExpenseClaims: false,
    version: 1,
    createdBy: 'user_1',
    createdAt: 1_788_825_600,
    updatedAt: 1_788_825_600,
    normalBalance: 'DEBIT',
    warnings: [],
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

describe('chartAccounts', () => {
  it('lists against the accounting collection with filters', async () => {
    const fetchMock = jsonOnce({
      object: 'list',
      data: [chartAccount()],
      has_more: false,
      total_count: 1,
      url: '/api/v1/accounting/accounts',
    })

    const result = await client(fetchMock).chartAccounts.list({
      classification: 'EXPENSE',
      exposeToInvoiceExpenses: true,
      limit: 50,
    })

    expect(result.error).toBeNull()
    expect(result.data?.data).toEqual([chartAccount()])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/accounting/accounts'),
      expect.objectContaining({ method: 'GET' })
    )
    const url = String(fetchMock.mock.calls[0]?.[0])
    expect(url).toContain('classification=EXPENSE')
    expect(url).toContain('exposeToInvoiceExpenses=true')
  })

  it('retrieves one chart account by ID', async () => {
    const fetchMock = jsonOnce(chartAccount())

    const result = await client(fetchMock).chartAccounts.retrieve('ca_office')

    expect(result.error).toBeNull()
    expect(result.data).toEqual(chartAccount())
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/accounting/accounts/ca_office`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('creates a chart account with the exact body', async () => {
    const fetchMock = jsonOnce(chartAccount())
    const body = {
      name: 'Office Supplies',
      code: '6100',
      classification: 'EXPENSE',
      type: 'EXPENSE',
    } as const

    const result = await client(fetchMock).chartAccounts.create(body)

    expect(result.error).toBeNull()
    expect(result.data).toEqual(chartAccount())
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/accounting/accounts`,
      expect.objectContaining({ method: 'POST' })
    )
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(JSON.parse(String(init.body))).toEqual(body)
  })

  it('updates a chart account with the version token', async () => {
    const fetchMock = jsonOnce(chartAccount({ version: 2 }))

    await client(fetchMock).chartAccounts.update('ca_office', {
      version: 1,
      name: 'Office & Supplies',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/accounting/accounts/ca_office`,
      expect.objectContaining({ method: 'PATCH' })
    )
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(JSON.parse(String(init.body))).toEqual({
      version: 1,
      name: 'Office & Supplies',
    })
  })

  it('deletes a chart account into a tombstone', async () => {
    const fetchMock = jsonOnce({
      object: 'chart-account',
      id: 'ca_office',
      deleted: true,
    })

    const result = await client(fetchMock).chartAccounts.delete('ca_office')

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'chart-account',
      id: 'ca_office',
      deleted: true,
    })
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/accounting/accounts/ca_office`,
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('rejects a payload with the legacy snake_case discriminator', async () => {
    const fetchMock = jsonOnce(chartAccount({ object: 'chart_account' }))

    const result = await client(fetchMock).chartAccounts.retrieve('ca_office')

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('rejects a payload missing the version token', async () => {
    const { version: _omitted, ...withoutVersion } = chartAccount()
    const fetchMock = jsonOnce(withoutVersion)

    const result = await client(fetchMock).chartAccounts.retrieve('ca_office')

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('propagates the error envelope as a value without throwing', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ data: null, error: { code: 'chart-accounts/not-found' } })
      )

    const result = await client(fetchMock).chartAccounts.retrieve('ca_missing')

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'chart-accounts/not-found' })
  })
})
