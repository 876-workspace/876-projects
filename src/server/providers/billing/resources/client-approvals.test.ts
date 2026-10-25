import { beforeEach, describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.js'

const BASE = 'https://billing.example.test'

function jsonFetch(body: unknown, init?: ResponseInit) {
  return vi.fn<typeof fetch>().mockResolvedValue(Response.json(body, init))
}

const approval = {
  object: 'billing-client-approval',
  id: 'bcap_1',
  customerId: 'cust_1',
  name: 'September packet',
  projectIds: ['bproj_1'],
  dueDate: null,
  description: null,
  shareNotes: false,
  status: 'draft',
  rejectionReason: null,
  decidedAt: null,
  decidedByContact: null,
  items: [
    {
      object: 'billing-client-approval-item',
      id: 'bcapi_1',
      timeBillingId: 'tbill_1',
      projectId: 'bproj_1',
      taskId: 'bptask_1',
      workDate: 1_700_000_000,
      minutes: 120,
      createdAt: 1_700_000_000,
    },
  ],
  timeBillingIds: ['tbill_1'],
  totalMinutes: 120,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
}

const listBody = (data: unknown[]) => ({
  data: { object: 'list', data, has_more: false, total_count: data.length, url: '/api/v1/client-approvals' },
  error: null,
})

describe('billing.clientApprovals resource', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists packets with filters', async () => {
    const fetchMock = jsonFetch(listBody([approval]))
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.list({ customerId: 'cust_1', status: 'submitted' })
    expect(result.data?.data[0]).toMatchObject({ id: 'bcap_1' })
    const [url] = fetchMock.mock.calls[0]!
    expect(url).toContain('/api/v1/client-approvals')
    expect(url).toContain('customerId=cust_1')
    expect(url).toContain('status=submitted')
  })

  it('creates a packet', async () => {
    const fetchMock = jsonFetch({ data: approval, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.create({
      customerId: 'cust_1',
      name: 'September packet',
      projectIds: ['bproj_1'],
      timeBillingIds: ['tbill_1'],
    })
    expect(result.data).toMatchObject({ id: 'bcap_1', status: 'draft' })
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'POST' })
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({ customerId: 'cust_1' })
  })

  it('retrieves a packet', async () => {
    const fetchMock = jsonFetch({ data: approval, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.retrieve('bcap_1')
    expect(result.data).toMatchObject({ totalMinutes: 120, timeBillingIds: ['tbill_1'] })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/client-approvals/bcap_1`)
  })

  it('updates a draft packet', async () => {
    const fetchMock = jsonFetch({ data: { ...approval, name: 'Renamed' }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.update('bcap_1', { name: 'Renamed' })
    expect(result.data).toMatchObject({ name: 'Renamed' })
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'PATCH' })
  })

  it('deletes a draft packet', async () => {
    const fetchMock = jsonFetch({ data: { object: 'billing-client-approval', id: 'bcap_1', deleted: true }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.del('bcap_1')
    expect(result.data).toMatchObject({ deleted: true })
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'DELETE' })
  })

  it('submits a packet', async () => {
    const fetchMock = jsonFetch({ data: { ...approval, status: 'submitted' }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.submit('bcap_1')
    expect(result.data).toMatchObject({ status: 'submitted' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/client-approvals/bcap_1/submit`)
  })

  it('approves a packet with the deciding contact', async () => {
    const fetchMock = jsonFetch({ data: { ...approval, status: 'approved' }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.approve('bcap_1', { decidedByContact: 'con_1' })
    expect(result.data).toMatchObject({ status: 'approved' })
    const [, init] = fetchMock.mock.calls[0]!
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({ decidedByContact: 'con_1' })
  })

  it('rejects a packet with a reason', async () => {
    const fetchMock = jsonFetch({ data: { ...approval, status: 'rejected' }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.reject('bcap_1', { rejectionReason: 'Hours look wrong' })
    expect(result.data).toMatchObject({ status: 'rejected' })
    const [, init] = fetchMock.mock.calls[0]!
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({ rejectionReason: 'Hours look wrong' })
  })

  it('recalls a packet', async () => {
    const fetchMock = jsonFetch({ data: approval, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.recall('bcap_1')
    expect(result.data).toMatchObject({ status: 'draft' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/client-approvals/bcap_1/recall`)
  })

  it('surfaces API errors through the result envelope', async () => {
    const fetchMock = jsonFetch({ data: null, error: { code: 'billing/client-approval-not-found', message: 'Missing' } })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.retrieve('bcap_nope')
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'billing/client-approval-not-found' })
  })

  it('rejects malformed packets at the schema boundary', async () => {
    const fetchMock = jsonFetch({ data: { ...approval, status: 'bogus' }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.retrieve('bcap_1')
    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('encodes packet ids in paths', async () => {
    const fetchMock = jsonFetch({ data: approval, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.clientApprovals.retrieve('bcap 1/a')
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/client-approvals/bcap%201%2Fa`)
  })

  it('round-trips share-notes disclosure', async () => {
    const fetchMock = jsonFetch({ data: { ...approval, shareNotes: true }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.create({
      customerId: 'cust_1',
      name: 'Packet',
      projectIds: ['bproj_1'],
      timeBillingIds: ['tbill_1'],
      shareNotes: true,
    })
    expect(result.data).toMatchObject({ shareNotes: true })
  })

  it('keeps money and internal notes out of the packet contract', async () => {
    const fetchMock = jsonFetch({ data: approval, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.clientApprovals.retrieve('bcap_1')
    const serialized = JSON.stringify(result.data)
    for (const leaked of ['amountMinor', 'billRate', 'costRate', 'internalNote']) {
      expect(serialized).not.toContain(leaked)
    }
  })

  it('aborts list requests with an abort signal', async () => {
    const fetchMock = jsonFetch(listBody([]))
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const controller = new AbortController()
    await client.clientApprovals.list({}, { signal: controller.signal })
    const [, init] = fetchMock.mock.calls[0]!
    expect((init as RequestInit).signal).toBe(controller.signal)
  })
})
