import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.js'

const departmentPayload = {
  object: 'org_department',
  id: 'dep_01',
  organization_id: 'org_4qR8',
  name: 'Mobile',
  code: null,
  description: null,
  parent_department_id: null,
  head_membership_id: null,
  status: 'active',
  kind: 'team',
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

describe('$876.departments org units', () => {
  it('creates with kind team', async () => {
    const fetchMock = jsonFetch({ data: departmentPayload, error: null })

    const result = await client(fetchMock).departments.create('org_4qR8', {
      name: 'Mobile',
      kind: 'team',
    })

    expect(result.error).toBeNull()
    expect(result.data?.kind).toBe('team')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/departments',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"kind":"team"'),
      })
    )
  })

  it('rejects an unknown kind client-side without a fetch', async () => {
    const fetchMock = jsonFetch({ data: departmentPayload, error: null })

    const result = await client(fetchMock).departments.create('org_4qR8', {
      name: 'Mobile',
      // @ts-expect-error Exercise runtime validation of an untyped caller.
      kind: 'squad',
    })

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('lists with kind and status query params', async () => {
    const fetchMock = jsonFetch({
      data: {
        object: 'list',
        data: [departmentPayload],
        has_more: false,
        url: '/organizations/org_4qR8/departments',
      },
      error: null,
    })

    const result = await client(fetchMock).departments.list('org_4qR8', {
      kind: 'team',
      status: 'active',
    })

    expect(result.error).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/departments?kind=team&status=active',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('lists without a query string when no filters are given', async () => {
    const fetchMock = jsonFetch({
      data: {
        object: 'list',
        data: [departmentPayload],
        has_more: false,
        url: '/organizations/org_4qR8/departments',
      },
      error: null,
    })

    const result = await client(fetchMock).departments.list('org_4qR8')

    expect(result.error).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/departments',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('parses kind on retrieve', async () => {
    const fetchMock = jsonFetch({ data: departmentPayload, error: null })

    const result = await client(fetchMock).departments.retrieve(
      'org_4qR8',
      'dep_01'
    )

    expect(result.error).toBeNull()
    expect(result.data?.kind).toBe('team')
  })

  it('updates kind to division', async () => {
    const fetchMock = jsonFetch({
      data: { ...departmentPayload, kind: 'division' },
      error: null,
    })

    const result = await client(fetchMock).departments.update(
      'org_4qR8',
      'dep_01',
      { kind: 'division' }
    )

    expect(result.error).toBeNull()
    expect(result.data?.kind).toBe('division')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4qR8/departments/dep_01',
      expect.objectContaining({
        method: 'PATCH',
        body: expect.stringContaining('"kind":"division"'),
      })
    )
  })
})
