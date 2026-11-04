import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.js'

const groupPayload = {
  object: 'org_group',
  id: 'grp_support',
  organization_id: 'org_4XmK9wQr',
  name: 'Support',
  description: null,
  status: 'active',
  deleted_at: null,
  deleted_by: null,
  deletion_reason: null,
  created_at: 1785000000,
  updated_at: 1785000000,
} as const

const memberPayload = {
  object: 'org_group_member',
  id: 'ggm_01',
  group_id: 'grp_support',
  membership_id: 'mem_8Zx1',
  user_id: 'user_2kL9mN4q',
  added_by: 'user_admin',
  created_at: 1785000000,
} as const

const assignmentPayload = {
  object: 'org_group_app_assignment',
  id: 'gga_01',
  group_id: 'grp_support',
  app_id: 'app_876-crm',
  app_role_id: 'rol_agent',
  created_by: 'user_admin',
  created_at: 1785000000,
} as const

const explainPayload = {
  object: 'app_access_explain',
  organization_id: 'org_4XmK9wQr',
  membership_id: 'mem_8Zx1',
  app_id: 'app_876-crm',
  entitled: true,
  assigned: true,
  permissions: ['tickets.edit', 'tickets.view'],
  sources: [
    { type: 'direct', role_id: 'rol_agent', permissions: ['tickets.view'] },
    {
      type: 'group',
      group_id: 'grp_support',
      role_id: 'rol_lead',
      permissions: ['tickets.edit'],
    },
  ],
  denies: [],
} as const

function jsonFetch(payload: unknown) {
  return vi.fn().mockResolvedValue({ json: () => Promise.resolve(payload) })
}

function client(fetchMock: ReturnType<typeof jsonFetch>) {
  return create876Client({ baseUrl: '/api', fetch: fetchMock })
}

describe('$876.groups', () => {
  it('creates a group', async () => {
    const fetchMock = jsonFetch({ data: groupPayload, error: null })

    const result = await client(fetchMock).groups.create('org_4XmK9wQr', {
      name: 'Support',
    })

    expect(result).toEqual({ data: groupPayload, error: null })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('lists groups with an optional status filter', async () => {
    const payload = {
      object: 'list',
      data: [groupPayload],
      has_more: false,
      url: '/organizations/org_4XmK9wQr/groups',
    }
    const fetchMock = jsonFetch({ data: payload, error: null })

    const result = await client(fetchMock).groups.list('org_4XmK9wQr', {
      status: 'active',
    })

    expect(result).toEqual({ data: payload, error: null })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups?status=active',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('retrieves, updates, and deletes a group', async () => {
    const fetchMock = jsonFetch({ data: groupPayload, error: null })
    const sdk = client(fetchMock)

    await sdk.groups.retrieve('org_4XmK9wQr', 'grp_support')
    await sdk.groups.update('org_4XmK9wQr', 'grp_support', {
      name: 'Support L2',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups/grp_support',
      expect.objectContaining({ method: 'GET' })
    )
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups/grp_support',
      expect.objectContaining({ method: 'PATCH' })
    )

    const deleteMock = jsonFetch({
      data: { object: 'org_group', id: 'grp_support', deleted: true },
      error: null,
    })
    const deleted = await client(deleteMock).groups.delete(
      'org_4XmK9wQr',
      'grp_support'
    )
    expect(deleted.error).toBeNull()
    expect(deleteMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups/grp_support',
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('adds, lists, and removes group members', async () => {
    const fetchMock = jsonFetch({ data: memberPayload, error: null })
    const sdk = client(fetchMock)

    await sdk.groups.members.add('org_4XmK9wQr', 'grp_support', {
      membership_id: 'mem_8Zx1',
    })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups/grp_support/members',
      expect.objectContaining({ method: 'POST' })
    )

    await sdk.groups.members.list('org_4XmK9wQr', 'grp_support')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups/grp_support/members',
      expect.objectContaining({ method: 'GET' })
    )

    await sdk.groups.members.remove('org_4XmK9wQr', 'grp_support', 'mem_8Zx1')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups/grp_support/members/mem_8Zx1',
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('assigns, lists, and removes group apps', async () => {
    const fetchMock = jsonFetch({ data: assignmentPayload, error: null })
    const sdk = client(fetchMock)

    await sdk.groups.apps.assign('org_4XmK9wQr', 'grp_support', {
      app_id: 'app_876-crm',
      app_role_id: 'rol_agent',
    })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups/grp_support/apps',
      expect.objectContaining({ method: 'POST' })
    )

    await sdk.groups.apps.list('org_4XmK9wQr', 'grp_support')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups/grp_support/apps',
      expect.objectContaining({ method: 'GET' })
    )

    await sdk.groups.apps.remove('org_4XmK9wQr', 'grp_support', 'app_876-crm')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/groups/grp_support/apps/app_876-crm',
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('rejects invalid params without hitting the network', async () => {
    const fetchMock = jsonFetch({ data: null, error: null })

    const result = await client(fetchMock).groups.create('org_4XmK9wQr', {
      name: '',
    })

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('$876.appAccess', () => {
  it('explains one member’s effective app access', async () => {
    const fetchMock = jsonFetch({ data: explainPayload, error: null })

    const result = await client(fetchMock).appAccess.explain(
      'org_4XmK9wQr',
      'mem_8Zx1',
      'app_876-crm'
    )

    expect(result).toEqual({ data: explainPayload, error: null })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/members/mem_8Zx1/apps/app_876-crm/access',
      expect.objectContaining({ method: 'GET' })
    )
  })
})
