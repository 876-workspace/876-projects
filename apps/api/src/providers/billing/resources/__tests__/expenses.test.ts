import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../../client.js'

const BASE = 'https://billing.example.test'
const ORG = 'org_1'

function expenseLine(overrides: Record<string, unknown> = {}) {
  return {
    object: 'expense-line',
    id: 'expl_1',
    chartAccountId: 'ca_office',
    itemId: null,
    description: 'Office supplies',
    quantity: '2',
    unitAmount: '1200',
    subtotalAmount: '2400',
    taxRateId: null,
    taxRate: null,
    taxName: null,
    taxAmount: '0',
    taxInclusive: false,
    recoverableTaxAmount: '0',
    totalAmount: '2400',
    customerId: null,
    projectId: null,
    billable: false,
    markupType: null,
    markupValue: null,
    billingStatus: 'NOT_BILLABLE',
    invoiceId: null,
    invoiceLineId: null,
    invoicedAt: null,
    position: 0,
    createdAt: 1_788_825_600,
    updatedAt: 1_788_825_600,
    ...overrides,
  }
}

function attachment(overrides: Record<string, unknown> = {}) {
  return {
    object: 'expense-attachment',
    id: 'expa_1',
    fileId: 'file_1',
    type: 'RECEIPT',
    position: 0,
    createdBy: 'user_1',
    createdAt: 1_788_825_600,
    ...overrides,
  }
}

function expense(overrides: Record<string, unknown> = {}) {
  return {
    object: 'expense',
    id: 'exp_1',
    customFields: {},
    number: 'EXP-0001',
    expenseDate: 1_788_825_600,
    vendorId: 'ven_1',
    vendorName: 'Acme Supplies',
    employeeId: null,
    paymentChartAccountId: 'ca_cash',
    currency: 'USD',
    exchangeRate: '1',
    subtotalAmount: '2400',
    taxAmount: '0',
    totalAmount: '2400',
    baseCurrencyTotal: '2400',
    baseCurrency: 'USD',
    customerId: null,
    projectId: null,
    billable: false,
    billingStatus: 'NOT_BILLABLE',
    referenceNumber: null,
    description: null,
    source: 'MANUAL',
    accountingStatus: 'DRAFT',
    journalEntryId: null,
    postedAt: null,
    postedBy: null,
    voidedAt: null,
    voidedBy: null,
    voidReason: null,
    includeAttachmentOnInvoice: false,
    metadata: null,
    createdBy: 'user_1',
    createdAt: 1_788_825_600,
    updatedAt: 1_788_825_600,
    lines: [expenseLine()],
    attachments: [attachment()],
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

describe('expenses', () => {
  it('lists against the tenant-scoped collection with filters', async () => {
    const fetchMock = jsonOnce({
      object: 'list',
      data: [expense()],
      has_more: false,
      total_count: 1,
      url: '/api/v1/expenses',
    })

    const result = await client(fetchMock).expenses.list({
      accountingStatus: 'DRAFT',
      vendorId: 'ven_1',
      limit: 25,
    })

    expect(result.error).toBeNull()
    expect(result.data?.data).toEqual([expense()])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/expenses'),
      expect.objectContaining({ method: 'GET' })
    )
    const url = String(fetchMock.mock.calls[0]?.[0])
    expect(url).toContain('accountingStatus=DRAFT')
    expect(url).toContain('vendorId=ven_1')
    expect(url).toContain('limit=25')
  })

  it('retrieves one expense by ID', async () => {
    const fetchMock = jsonOnce(expense())

    const result = await client(fetchMock).expenses.retrieve('exp_1')

    expect(result.error).toBeNull()
    expect(result.data).toEqual(expense())
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expenses/exp_1`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('creates a draft expense with the exact body', async () => {
    const fetchMock = jsonOnce(expense())
    const body = {
      expenseDate: 1_788_825_600,
      currency: 'USD',
      baseCurrency: 'USD',
      totalAmount: '2400',
      lines: [{ chartAccountId: 'ca_office', totalAmount: '2400' }],
    }

    const result = await client(fetchMock).expenses.create(body)

    expect(result.error).toBeNull()
    expect(result.data).toEqual(expense())
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expenses`,
      expect.objectContaining({ method: 'POST' })
    )
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(JSON.parse(String(init.body))).toEqual(body)
  })

  it('updates an expense header with the exact body', async () => {
    const fetchMock = jsonOnce(expense({ description: 'Updated' }))

    await client(fetchMock).expenses.update('exp_1', {
      description: 'Updated',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expenses/exp_1`,
      expect.objectContaining({ method: 'PATCH' })
    )
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(JSON.parse(String(init.body))).toEqual({ description: 'Updated' })
  })

  it('deletes a draft expense into a tombstone', async () => {
    const fetchMock = jsonOnce({
      object: 'expense',
      id: 'exp_1',
      deleted: true,
    })

    const result = await client(fetchMock).expenses.delete('exp_1')

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'expense',
      id: 'exp_1',
      deleted: true,
    })
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expenses/exp_1`,
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('duplicates an expense onto a new business date', async () => {
    const fetchMock = jsonOnce(expense({ id: 'exp_2' }))

    const result = await client(fetchMock).expenses.duplicate('exp_1', {
      expenseDate: 1_788_912_000,
    })

    expect(result.error).toBeNull()
    expect(result.data?.id).toBe('exp_2')
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expenses/exp_1/duplicate`,
      expect.objectContaining({ method: 'POST' })
    )
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(JSON.parse(String(init.body))).toEqual({
      expenseDate: 1_788_912_000,
    })
  })

  it('creates an attachment with the exact body', async () => {
    const fetchMock = jsonOnce(attachment())

    const result = await client(fetchMock).expenses.attachments.create(
      'exp_1',
      { fileId: 'file_1', type: 'RECEIPT' }
    )

    expect(result.error).toBeNull()
    expect(result.data).toEqual(attachment())
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expenses/exp_1/attachments`,
      expect.objectContaining({ method: 'POST' })
    )
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(JSON.parse(String(init.body))).toEqual({
      fileId: 'file_1',
      type: 'RECEIPT',
    })
  })

  it('deletes an attachment into a tombstone', async () => {
    const fetchMock = jsonOnce({
      object: 'expense-attachment',
      id: 'expa_1',
      deleted: true,
    })

    const result = await client(fetchMock).expenses.attachments.delete(
      'exp_1',
      'expa_1'
    )

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'expense-attachment',
      id: 'expa_1',
      deleted: true,
    })
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/expenses/exp_1/attachments/expa_1`,
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('lists unbilled lines with the customerId in the path, not the query', async () => {
    const fetchMock = jsonOnce({
      object: 'list',
      data: [],
      has_more: false,
      total_count: 0,
      url: '/api/v1/customers/cus_1/unbilled-expenses',
    })

    const result = await client(fetchMock).expenses.unbilled.list('cus_1')

    expect(result.error).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/customers/cus_1/unbilled-expenses`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('parses the unbilled picker billable amount as a string', async () => {
    const fetchMock = jsonOnce({
      object: 'list',
      data: [
        {
          object: 'expense-line',
          id: 'expl_1',
          expenseId: 'exp_1',
          expenseNumber: 'EXP-0001',
          expenseDate: 1788825600,
          vendorName: null,
          currency: 'USD',
          chartAccountId: 'ca_office',
          description: null,
          quantity: null,
          unitAmount: '2000',
          subtotalAmount: '2000',
          taxAmount: '0',
          totalAmount: '2000',
          billableAmount: '2200',
          billable: true,
          billingStatus: 'UNBILLED',
          position: 0,
        },
      ],
      has_more: false,
      total_count: 1,
      url: '/api/v1/customers/cus_1/unbilled-expenses',
    })
    const result = await client(fetchMock).expenses.unbilled.list('cus_1')
    expect(result.error).toBeNull()
    expect(result.data?.data[0]?.billableAmount).toBe('2200')
  })

  it('keeps money as strings and rates as strings through a round trip', async () => {
    const fetchMock = jsonOnce(expense())

    const result = await client(fetchMock).expenses.retrieve('exp_1')

    expect(result.error).toBeNull()
    expect(result.data?.totalAmount).toBe('2400')
    expect(typeof result.data?.totalAmount).toBe('string')
    expect(result.data?.exchangeRate).toBe('1')
    expect(typeof result.data?.exchangeRate).toBe('string')
    expect(result.data?.lines[0]?.unitAmount).toBe('1200')
  })

  it('rejects a payload where money arrives as a JSON number', async () => {
    const fetchMock = jsonOnce(expense({ totalAmount: 2400 }))

    const result = await client(fetchMock).expenses.retrieve('exp_1')

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('rejects a payload with the legacy snake_case discriminator', async () => {
    const fetchMock = jsonOnce(expense({ object: 'expense_line' }))

    const result = await client(fetchMock).expenses.retrieve('exp_1')

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('propagates the error envelope as a value without throwing', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ data: null, error: { code: 'expenses/not-found' } })
      )

    const result = await client(fetchMock).expenses.retrieve('exp_missing')

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'expenses/not-found' })
  })
})
