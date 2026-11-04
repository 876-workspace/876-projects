import { beforeEach, describe, expect, it, vi } from 'vitest'

import { create876BillingIntegrationClient } from '../client.js'

import { testCredential } from '../../test-credential.js'

function jsonFetch(body: unknown, init?: ResponseInit) {
  return vi.fn<typeof fetch>().mockResolvedValue(Response.json(body, init))
}

const BASE = 'https://billing.example.test'
const ORG = 'org_1'

const project = {
  object: 'billing-project',
  id: 'bproj_1',
  customerId: 'cust_1',
  name: 'Website',
  description: null,
  status: 'active',
  billingBasis: 'hourly',
  rateSource: 'project',
  currency: 'USD',
  fixedFeeMinor: null,
  hoursPerDayMinutes: 480,
  projectsProjectId: null,
  requiresCustomerApproval: false,
  budgetMinutes: null,
  budgetAmountMinor: null,
  startDate: null,
  endDate: null,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
}

describe('integration billingProjects resource', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists projects for an organization', async () => {
    const fetchMock = jsonFetch({ data: { object: 'list', data: [project], has_more: false, total_count: 1, url: '/x' }, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.list(ORG)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/integrations/organizations/${ORG}/billing-projects`)
  })

  it('creates a project for an organization', async () => {
    const fetchMock = jsonFetch({ data: project, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.create(ORG, { customerId: 'cust_1', name: 'Website', billingBasis: 'hourly', rateSource: 'project', currency: 'USD' })
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'POST' })
  })

  it('retrieves a project', async () => {
    const fetchMock = jsonFetch({ data: project, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.retrieve(ORG, 'bproj_1')
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/billing-projects/bproj_1')
  })

  it('updates a project', async () => {
    const fetchMock = jsonFetch({ data: project, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.update(ORG, 'bproj_1', { name: 'New' })
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'PATCH' })
  })

  it('deletes a project', async () => {
    const fetchMock = jsonFetch({ data: { object: 'billing-project', id: 'bproj_1', deleted: true }, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.del(ORG, 'bproj_1')
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'DELETE' })
  })

  it('creates an invoice from time with an idempotency key', async () => {
    const fetchMock = jsonFetch({ data: { object: 'invoice', id: 'inv_1', replayed: false }, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    const result = await client.billingProjects.createInvoice(ORG, 'bproj_1', {
      periodStart: 0,
      periodEnd: 9_999_999_999,
      grouping: 'project',
      timeBillingIds: ['tbill_1'],
      idempotencyKey: 'k1',
    })
    expect(result.data).toMatchObject({ id: 'inv_1' })
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toMatchObject({ idempotencyKey: 'k1' })
  })

  it('documents the approval attestation contract on createInvoice', async () => {
    const fetchMock = jsonFetch({ data: { object: 'invoice', id: 'inv_1', replayed: false }, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.createInvoice(ORG, 'bproj_1', {
      periodStart: 0,
      periodEnd: 1,
      grouping: 'detailed',
      timeBillingIds: ['tbill_1'],
      approvedTimeEntryIds: ['tme_1'],
      idempotencyKey: 'k2',
    })
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toMatchObject({ approvedTimeEntryIds: ['tme_1'] })
  })

  it('manages tasks through the service path', async () => {
    const task = { object: 'billing-project-task', id: 'bptask_1', projectId: 'bproj_1', name: 'Design', description: null, estimatedMinutes: null, active: true, createdAt: 1, updatedAt: 1 }
    const fetchMock = jsonFetch({ data: task, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.createTask(ORG, 'bproj_1', { name: 'Design' })
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/billing-projects/bproj_1/tasks')
  })

  it('lists tasks through the service path', async () => {
    const fetchMock = jsonFetch({ data: { object: 'list', data: [], has_more: false, total_count: 0, url: '/x' }, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.listTasks(ORG, 'bproj_1')
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/tasks')
  })

  it('manages members through the service path', async () => {
    const member = { object: 'billing-project-member', id: 'bpmem_1', projectId: 'bproj_1', userId: 'user_1', role: null, active: true, createdAt: 1, updatedAt: 1 }
    const fetchMock = jsonFetch({ data: member, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.createMember(ORG, 'bproj_1', { userId: 'user_1' })
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/members')
  })

  it('manages rates through the service path', async () => {
    const rate = { object: 'billing-project-rate', id: 'bprate_1', projectId: 'bproj_1', kind: 'bill', unit: 'hour', taskId: null, memberUserId: null, amountMinor: '6000', effectiveFrom: 1, effectiveTo: null, createdAt: 1, updatedAt: 1 }
    const fetchMock = jsonFetch({ data: rate, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.createRate(ORG, 'bproj_1', { kind: 'bill', unit: 'hour', amountMinor: '6000', effectiveFrom: 1 })
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/rates')
  })

  it('upserts a Time fact on the service path', async () => {
    const timeBilling = { object: 'billing-time-billing', id: 'tbill_1', timeEntryId: 'tme_1', projectId: 'bproj_1', taskId: null, workerId: 'user_1', workDate: 1, minutes: 60, billable: true, status: 'unbilled', customerApprovalStatus: 'not-required', allocatedMinutes: 0, createdAt: 1, updatedAt: 1 }
    const fetchMock = jsonFetch({ data: timeBilling, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.upsertTimeBilling(ORG, { timeEntryId: 'tme_1', projectId: 'bproj_1', workerId: 'user_1', workDate: 1, minutes: 60, billable: true })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/integrations/organizations/${ORG}/time-billings/upsert`)
  })

  it('lists time billings on the service path', async () => {
    const fetchMock = jsonFetch({ data: { object: 'list', data: [], has_more: false, total_count: 0, url: '/x' }, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.listTimeBillings(ORG, { projectId: 'bproj_1' })
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/time-billings')
  })

  it('reads the unbilled summary on the service path', async () => {
    const fetchMock = jsonFetch({ data: { object: 'list', data: [], has_more: false, total_count: 0, url: '/x' }, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.unbilledSummary(ORG, {})
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/unbilled-summary')
  })

  it('writes off time on the service path', async () => {
    const fetchMock = jsonFetch({ data: { object: 'billing-time-write-off', count: 1 }, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.writeOffTimeBillings(ORG, ['tbill_1'])
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/write-off')
  })

  it('reads profitability on the service path', async () => {
    const payload = { object: 'billing-project-profitability', projectId: 'bproj_1', currency: 'USD', revenueMinor: '0', labourCostMinor: '0', unbilledWipMinor: '0', grossProfitMinor: '0' }
    const fetchMock = jsonFetch({ data: payload, error: null })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    await client.billingProjects.profitability(ORG, 'bproj_1')
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/profitability')
  })

  it('returns service errors as values', async () => {
    const fetchMock = jsonFetch({ data: null, error: { code: 'billing/time-unpriced', message: 'Unpriced.' } }, { status: 422 })
    const client = create876BillingIntegrationClient({ baseUrl: BASE, credential: testCredential().credential, fetch: fetchMock })
    const result = await client.billingProjects.createInvoice(ORG, 'bproj_1', {
      periodStart: 0, periodEnd: 1, grouping: 'project', timeBillingIds: ['tbill_1'], idempotencyKey: 'k1',
    })
    expect(result.error).toMatchObject({ code: 'billing/time-unpriced' })
  })
})
