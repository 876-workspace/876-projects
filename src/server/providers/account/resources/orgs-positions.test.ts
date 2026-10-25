import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.js'

const positionPayload = {
  object: 'org_position',
  id: 'pos_01',
  organization_id: 'org_4qR8',
  name: 'Cashier',
  code: 'CASH',
  description: null,
  default_department_id: null,
  level: 'L2',
  status: 'active',
  member_count: 2,
  metadata: null,
  deleted_at: null,
  deleted_by: null,
  deletion_reason: null,
  created_at: 1785000000,
  updated_at: 1785000000,
} as const

const employeePayload = {
  object: 'employee_profile',
  id: 'emp_01',
  membership_id: 'mem_01',
  organization_id: 'org_4qR8',
  user_id: 'user_2kL9',
  employee_number: 'E-001',
  job_title: 'Cashier',
  department_id: null,
  location_id: null,
  position_id: 'pos_01',
  manager_membership_id: null,
  employment_type: 'full-time',
  employment_status: 'active',
  managed_by: 'enterprise',
  hr_worker_id: null,
  source_system: null,
  source_revision: null,
  source_updated_at: null,
  managed_by_changed_at: null,
  work_location_text: null,
  division: null,
  cost_center: null,
  work_email: null,
  work_phone: null,
  start_date: null,
  end_date: null,
  metadata: null,
  deleted_at: null,
  deleted_by: null,
  deletion_reason: null,
  created_at: 1785000000,
  updated_at: 1785000000,
} as const

function jsonFetch(payload: unknown) {
  return vi.fn().mockResolvedValue({ json: () => Promise.resolve(payload) })
}

function client(fetchMock: ReturnType<typeof jsonFetch>) {
  return create876Client({ baseUrl: '/api', fetch: fetchMock })
}

describe('$876.positions catalog', () => {
  it('creates with code and level', async () => {
    const fetchMock = jsonFetch({ data: positionPayload, error: null })

    const result = await client(fetchMock).positions.create('org_4qR8', {
      name: 'Cashier',
      code: 'CASH',
      level: 'L2',
    })

    expect(result.error).toBeNull()
    expect(result.data?.code).toBe('CASH')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/positions',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"code":"CASH"'),
      })
    )
  })

  it('lists with a status query param', async () => {
    const fetchMock = jsonFetch({
      data: {
        object: 'list',
        data: [positionPayload],
        has_more: false,
        url: '/organizations/org_4qR8/positions',
      },
      error: null,
    })

    const result = await client(fetchMock).positions.list('org_4qR8', {
      status: 'archived',
    })

    expect(result.error).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/positions?status=archived',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('lists without a query string when no filters are given', async () => {
    const fetchMock = jsonFetch({
      data: {
        object: 'list',
        data: [positionPayload],
        has_more: false,
        url: '/organizations/org_4qR8/positions',
      },
      error: null,
    })

    const result = await client(fetchMock).positions.list('org_4qR8')

    expect(result.error).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/positions',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('parses member_count on retrieve', async () => {
    const fetchMock = jsonFetch({ data: positionPayload, error: null })

    const result = await client(fetchMock).positions.retrieve('org_4qR8', 'pos_01')

    expect(result.error).toBeNull()
    expect(result.data?.member_count).toBe(2)
  })

  it('updates level', async () => {
    const fetchMock = jsonFetch({
      data: { ...positionPayload, level: 'L3' },
      error: null,
    })

    const result = await client(fetchMock).positions.update('org_4qR8', 'pos_01', {
      level: 'L3',
    })

    expect(result.error).toBeNull()
    expect(result.data?.level).toBe('L3')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/positions/pos_01',
      expect.objectContaining({
        method: 'PATCH',
        body: expect.stringContaining('"level":"L3"'),
      })
    )
  })

  it('deletes a position', async () => {
    const fetchMock = jsonFetch({
      data: { object: 'org_position', id: 'pos_01', deleted: true },
      error: null,
    })

    const result = await client(fetchMock).positions.delete('org_4qR8', 'pos_01')

    expect(result.error).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/positions/pos_01',
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('lists members holding a position', async () => {
    const fetchMock = jsonFetch({
      data: {
        object: 'list',
        data: [employeePayload],
        has_more: false,
        url: '/organizations/org_4qR8/positions/pos_01/members',
      },
      error: null,
    })

    const result = await client(fetchMock).positions.members('org_4qR8', 'pos_01')

    expect(result.error).toBeNull()
    expect(result.data?.data).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/positions/pos_01/members',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('creates an employee with position_id', async () => {
    const fetchMock = jsonFetch({ data: employeePayload, error: null })

    const result = await client(fetchMock).employees.create('org_4qR8', {
      membership_id: 'mem_01',
      position_id: 'pos_01',
    })

    expect(result.error).toBeNull()
    expect(result.data?.position_id).toBe('pos_01')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/employees',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"position_id":"pos_01"'),
      })
    )
  })
})
