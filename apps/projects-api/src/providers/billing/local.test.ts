import { beforeEach, afterEach, expect, it, vi } from 'vitest'
const { repository } = vi.hoisted(() => ({
  repository: { get: vi.fn(), create: vi.fn() },
}))
vi.mock('./local.repository.js', () => ({ localInvoiceRepository: repository }))
import { billingLocal } from './local.js'
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-25T12:00:00Z'))
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('Unexpected network access')
    })
  )
  repository.get.mockResolvedValue(null)
  repository.create.mockImplementation(
    async (_org, _key, requestHash, _id, data) => ({ requestHash, data })
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
it('creates exact minor-unit draft invoices through the existing SDK contract', async () => {
  const invoices = billingLocal.createClient().invoices
  const result = await invoices.create(
    'org_local',
    {
      customerId: 'customer_local',
      currency: 'USD',
      lines: [
        {
          description: 'Development',
          quantity: 3,
          unitAmount: '9007199254740993',
          taxAmount: '20',
          discountAmount: '10',
        },
      ],
      discountAmount: '5',
      shippingAmount: '2',
    },
    { idempotencyKey: 'local-invoice-1' }
  )
  expect(result.error).toBeNull()
  expect(result.data).toMatchObject({
    status: 'DRAFT',
    subtotalAmount: '27021597764222979',
    totalAmount: '27021597764222986',
  })
  repository.get.mockResolvedValue({ data: result.data })
  expect((await invoices.retrieve('org_local', result.data!.id)).data?.id).toBe(
    result.data!.id
  )
  expect(repository.get).toHaveBeenCalledWith('org_local', result.data!.id)
  expect(fetch).not.toHaveBeenCalled()
})
it('reuses idempotent invoices and rejects conflicting retries', async () => {
  const invoices = billingLocal.createClient().invoices
  const input = {
    customerId: 'customer_local',
    lines: [{ quantity: 1, unitAmount: '100' }],
  }
  const first = await invoices.create('org_local', input, {
    idempotencyKey: 'local-invoice-1',
  })
  const row = {
    requestHash: repository.create.mock.calls[0]![2],
    data: first.data,
  }
  repository.create.mockResolvedValue(row)
  expect(
    (
      await invoices.create('org_local', input, {
        idempotencyKey: 'local-invoice-1',
      })
    ).data?.id
  ).toBe(first.data!.id)
  expect(
    (
      await invoices.create(
        'org_local',
        { ...input, customerId: 'other' },
        { idempotencyKey: 'local-invoice-1' }
      )
    ).error
  ).not.toBeNull()
})
it('returns errors for absent invoices and unsupported pricing without throwing', async () => {
  const invoices = billingLocal.createClient().invoices
  expect(
    (await invoices.retrieve('org_other', 'inv_missing')).error
  ).not.toBeNull()
  expect(
    (
      await invoices.create(
        'org_local',
        {
          customerId: 'customer_local',
          lines: [{ priceId: 'external-price' }],
        },
        { idempotencyKey: 'local-invoice-1' }
      )
    ).error
  ).not.toBeNull()
  expect(repository.create).not.toHaveBeenCalled()
})
it('returns explicit errors for hosted finance projections', async () => {
  const client = billingLocal.createSessionClient('org_local')
  expect((await client.projects.list()).error?.message).toContain(
    'not available in local mode'
  )
  expect(
    (await client.projects.profitability('project_local')).error?.message
  ).toContain('not available in local mode')
})
