import { beforeEach, describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.js'

const BASE = 'https://billing.example.test'

function jsonFetch(body: unknown, init?: ResponseInit) {
  return vi.fn<typeof fetch>().mockResolvedValue(Response.json(body, init))
}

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

const task = {
  object: 'billing-project-task',
  id: 'bptask_1',
  projectId: 'bproj_1',
  name: 'Design',
  description: null,
  estimatedMinutes: null,
  active: true,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
}

const member = {
  object: 'billing-project-member',
  id: 'bpmem_1',
  projectId: 'bproj_1',
  userId: 'user_1',
  role: null,
  active: true,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
}

const rate = {
  object: 'billing-project-rate',
  id: 'bprate_1',
  projectId: 'bproj_1',
  kind: 'bill',
  unit: 'hour',
  taskId: null,
  memberUserId: null,
  amountMinor: '6000',
  effectiveFrom: 1_700_000_000,
  effectiveTo: null,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
}

const timeBilling = {
  object: 'billing-time-billing',
  id: 'tbill_1',
  timeEntryId: 'tme_1',
  projectId: 'bproj_1',
  taskId: null,
  workerId: 'user_1',
  workDate: 1_700_000_000,
  minutes: 60,
  billable: true,
  status: 'unbilled',
  customerApprovalStatus: 'not-required',
  allocatedMinutes: 0,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
}

describe('billing.projects resource', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists projects', async () => {
    const fetchMock = jsonFetch({ data: { object: 'list', data: [project], has_more: false, total_count: 1, url: '/api/v1/projects' }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.projects.list()
    expect(result.data?.data[0]).toMatchObject({ id: 'bproj_1' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/projects`)
  })

  it('creates a project', async () => {
    const fetchMock = jsonFetch({ data: project, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projects.create({ customerId: 'cust_1', name: 'Website', billingBasis: 'hourly', rateSource: 'project', currency: 'USD' })
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'POST' })
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({ name: 'Website' })
  })

  it('retrieves a project', async () => {
    const fetchMock = jsonFetch({ data: project, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projects.retrieve('bproj_1')
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/projects/bproj_1`)
  })

  it('updates a project', async () => {
    const fetchMock = jsonFetch({ data: project, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projects.update('bproj_1', { name: 'New' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/projects/bproj_1`)
  })

  it('deletes a project', async () => {
    const fetchMock = jsonFetch({ data: { object: 'billing-project', id: 'bproj_1', deleted: true }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projects.del('bproj_1')
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'DELETE' })
  })

  it('reads profitability', async () => {
    const payload = { object: 'billing-project-profitability', projectId: 'bproj_1', currency: 'USD', revenueMinor: '0', labourCostMinor: '0', unbilledWipMinor: '0', grossProfitMinor: '0' }
    const fetchMock = jsonFetch({ data: payload, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.projects.profitability('bproj_1')
    expect(result.data).toMatchObject({ projectId: 'bproj_1' })
  })

  it('encodes a project id with path characters', async () => {
    const fetchMock = jsonFetch({ data: project, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projects.retrieve('bproj/one two')
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/projects/bproj%2Fone%20two`)
  })
})

describe('billing.projectTasks resource', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists tasks', async () => {
    const fetchMock = jsonFetch({ data: { object: 'list', data: [task], has_more: false, total_count: 1, url: '/x' }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectTasks.list('bproj_1')
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/projects/bproj_1/tasks`)
  })

  it('creates a task', async () => {
    const fetchMock = jsonFetch({ data: task, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectTasks.create('bproj_1', { name: 'Design' })
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'POST' })
  })

  it('updates a task', async () => {
    const fetchMock = jsonFetch({ data: task, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectTasks.update('bproj_1', 'bptask_1', { name: 'Build' })
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/tasks/bptask_1')
  })

  it('deletes a task', async () => {
    const fetchMock = jsonFetch({ data: { object: 'billing-project-task', id: 'bptask_1', deleted: true }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectTasks.del('bproj_1', 'bptask_1')
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'DELETE' })
  })
})

describe('billing.projectMembers resource', () => {
  it('lists members', async () => {
    const fetchMock = jsonFetch({ data: { object: 'list', data: [member], has_more: false, total_count: 1, url: '/x' }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectMembers.list('bproj_1')
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/projects/bproj_1/members`)
  })

  it('creates a member', async () => {
    const fetchMock = jsonFetch({ data: member, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectMembers.create('bproj_1', { userId: 'user_1' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('updates a member', async () => {
    const fetchMock = jsonFetch({ data: member, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectMembers.update('bproj_1', 'bpmem_1', { role: 'lead' })
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/members/bpmem_1')
  })

  it('deletes a member', async () => {
    const fetchMock = jsonFetch({ data: { object: 'billing-project-member', id: 'bpmem_1', deleted: true }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectMembers.del('bproj_1', 'bpmem_1')
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'DELETE' })
  })
})

describe('billing.projectRates resource', () => {
  it('lists rates', async () => {
    const fetchMock = jsonFetch({ data: { object: 'list', data: [rate], has_more: false, total_count: 1, url: '/x' }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectRates.list('bproj_1')
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/v1/projects/bproj_1/rates`)
  })

  it('creates a rate', async () => {
    const fetchMock = jsonFetch({ data: rate, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectRates.create('bproj_1', { kind: 'bill', unit: 'hour', amountMinor: '6000', effectiveFrom: 1_700_000_000 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('updates a rate', async () => {
    const fetchMock = jsonFetch({ data: rate, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectRates.update('bproj_1', 'bprate_1', { effectiveTo: 1_800_000_000 })
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/rates/bprate_1')
  })

  it('deletes a rate', async () => {
    const fetchMock = jsonFetch({ data: { object: 'billing-project-rate', id: 'bprate_1', deleted: true }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.projectRates.del('bproj_1', 'bprate_1')
    const [, init] = fetchMock.mock.calls[0]!
    expect(init).toMatchObject({ method: 'DELETE' })
  })
})

describe('billing.timeBillings resource', () => {
  it('lists time billings with filters', async () => {
    const fetchMock = jsonFetch({ data: { object: 'list', data: [timeBilling], has_more: false, total_count: 1, url: '/x' }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.timeBillings.list({ projectId: 'bproj_1', status: 'unbilled' })
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/api/v1/time-billings')
  })

  it('reads the unbilled summary', async () => {
    const payload = { object: 'list', data: [], has_more: false, total_count: 0, url: '/x' }
    const fetchMock = jsonFetch({ data: payload, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    await client.timeBillings.unbilledSummary({ projectId: 'bproj_1' })
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/unbilled-summary')
  })

  it('writes off time', async () => {
    const fetchMock = jsonFetch({ data: { object: 'billing-time-write-off', count: 1 }, error: null })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.timeBillings.writeOff(['tbill_1'])
    expect(result.data).toMatchObject({ count: 1 })
  })

  it('returns API errors as values rather than throwing', async () => {
    const fetchMock = jsonFetch({ data: null, error: { code: 'billing/project-not-found', message: 'Not found.' } }, { status: 404 })
    const client = create876Client({ baseUrl: BASE, fetch: fetchMock })
    const result = await client.projects.retrieve('missing')
    expect(result.error).toMatchObject({ code: 'billing/project-not-found' })
  })
})
