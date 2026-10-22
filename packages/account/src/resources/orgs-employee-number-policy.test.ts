import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.ts'

const policyPayload = {
  object: 'employee_number_policy',
  organization_id: 'org_4qR8',
  enabled: true,
  prefix: 'EMP-',
  suffix: null,
  padding: 5,
  include_year: true,
  next_value: 42,
  updated_by: null,
  preview: 'EMP-2026-00042',
  created_at: 1785000000,
  updated_at: 1785000000,
} as const

function jsonFetch(payload: unknown) {
  return vi.fn().mockResolvedValue({ json: () => Promise.resolve(payload) })
}

function client(fetchMock: ReturnType<typeof jsonFetch>) {
  return create876Client({ baseUrl: '/api', fetch: fetchMock })
}

describe('$876.employeeNumberPolicy', () => {
  it('retrieves the policy via the employee-number-policy path', async () => {
    // ARRANGE
    const fetchMock = jsonFetch({ data: policyPayload, error: null })

    // ACT
    const result = await client(fetchMock).employeeNumberPolicy.retrieve(
      'org_4qR8'
    )

    // ASSERT
    expect(result).toEqual({ data: policyPayload, error: null })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/employee-number-policy',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('updates the policy via PATCH with preview', async () => {
    // ARRANGE
    const fetchMock = jsonFetch({ data: policyPayload, error: null })

    // ACT
    const result = await client(fetchMock).employeeNumberPolicy.update(
      'org_4qR8',
      { enabled: true, prefix: 'EMP-', padding: 5, include_year: true }
    )

    // ASSERT
    expect(result.error).toBeNull()
    expect(result.data?.preview).toBe('EMP-2026-00042')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/employee-number-policy',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({
          enabled: true,
          prefix: 'EMP-',
          padding: 5,
          include_year: true,
        }),
      })
    )
  })

  it('rejects padding above 12 before any request', async () => {
    // ARRANGE
    const fetchMock = jsonFetch({ data: policyPayload, error: null })

    // ACT
    const result = await client(fetchMock).employeeNumberPolicy.update(
      'org_4qR8',
      { padding: 13 }
    )

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
