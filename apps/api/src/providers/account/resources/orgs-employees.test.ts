import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.js'

const employeePayload = {
  object: 'employee_profile',
  id: 'emp_01',
  membership_id: 'mem_01',
  organization_id: 'org_4qR8',
  user_id: 'user_2kL9',
  employee_number: 'E-001',
  job_title: 'Support Lead',
  department_id: null,
  location_id: null,
  position_id: null,
  manager_membership_id: null,
  employment_type: 'full-time',
  employment_status: 'active',
  managed_by: 'enterprise',
  hr_worker_id: null,
  source_system: null,
  source_revision: null,
  source_updated_at: null,
  managed_by_changed_at: null,
  work_location_text: 'Remote — Kingston',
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

describe('$876.employees.retrieve work-profile lookup', () => {
  it('retrieves by legacy id string via the employees path', async () => {
    const fetchMock = jsonFetch({ data: employeePayload, error: null })

    const result = await client(fetchMock).employees.retrieve(
      'org_4qR8',
      'emp_01'
    )

    expect(result).toEqual({ data: employeePayload, error: null })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/employees/emp_01',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('retrieves by typed { id } via the employees path', async () => {
    const fetchMock = jsonFetch({ data: employeePayload, error: null })

    const result = await client(fetchMock).employees.retrieve('org_4qR8', {
      id: 'emp_01',
    })

    expect(result).toEqual({ data: employeePayload, error: null })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/employees/emp_01',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('retrieves by { membershipId } via the member work-profile path', async () => {
    const fetchMock = jsonFetch({ data: employeePayload, error: null })

    const result = await client(fetchMock).employees.retrieve('org_4qR8', {
      membershipId: 'mem_01',
    })

    expect(result).toEqual({ data: employeePayload, error: null })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/members/mem_01/work-profile',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('parses managed_by, hr_worker_id, and work_location_text', async () => {
    const fetchMock = jsonFetch({ data: employeePayload, error: null })

    const result = await client(fetchMock).employees.retrieve('org_4qR8', {
      membershipId: 'mem_01',
    })

    expect(result.error).toBeNull()
    expect(result.data?.managed_by).toBe('enterprise')
    expect(result.data?.hr_worker_id).toBeNull()
    expect(result.data?.work_location_text).toBe('Remote — Kingston')
    expect(result.data?.employment_type).toBe('full-time')
  })
})
