import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.ts'

const policyPayload = {
  object: 'org_access_policy',
  id: 'apl_financeApprovers',
  organization_id: 'org_4XmK9wQr',
  name: 'Finance approvers',
  description: null,
  status: 'active',
  target_group_id: 'grp_approvers',
  rule: {
    all: [
      { attribute: 'department', operator: 'in', values: ['dep_finance'] },
      { attribute: 'position', operator: 'in', values: ['pos_accountant'] },
    ],
  },
  created_by: 'user_admin',
  updated_by: 'user_admin',
  created_at: 1785000000,
  updated_at: 1785000000,
} as const

const reconciliationPayload = {
  object: 'org_access_policy_reconciliation',
  policy_id: 'apl_financeApprovers',
  organization_id: 'org_4XmK9wQr',
  group_id: 'grp_approvers',
  invalid_rule: false,
  to_add: ['mem_8Zx1'],
  to_remove: [],
  unchanged: ['mem_9Qw2'],
  details: [
    {
      membership_id: 'mem_8Zx1',
      matched: true,
      action: 'add',
      reasons: [
        {
          condition: {
            attribute: 'department',
            operator: 'in',
            values: ['dep_finance'],
          },
          matched: true,
          actual: 'dep_finance',
        },
      ],
    },
  ],
} as const

const explanationPayload = {
  object: 'org_access_policy_explanation',
  policy_id: 'apl_financeApprovers',
  organization_id: 'org_4XmK9wQr',
  membership_id: 'mem_8Zx1',
  matched: true,
  invalid_rule: false,
  reasons: [
    {
      condition: {
        attribute: 'department',
        operator: 'in',
        values: ['dep_finance'],
      },
      matched: true,
      actual: 'dep_finance',
    },
  ],
} as const

function jsonFetch(payload: unknown) {
  return vi.fn().mockResolvedValue({ json: () => Promise.resolve(payload) })
}

function client(fetchMock: ReturnType<typeof jsonFetch>) {
  return create876Client({ baseUrl: '/api', fetch: fetchMock })
}

describe('$876.accessPolicies', () => {
  it('creates an access policy', async () => {
    const fetchMock = jsonFetch({ data: policyPayload, error: null })

    const result = await client(fetchMock).accessPolicies.create(
      'org_4XmK9wQr',
      {
        name: 'Finance approvers',
        target_group_id: 'grp_approvers',
        rule: {
          all: [
            { attribute: 'department', operator: 'in', values: ['dep_finance'] },
            { attribute: 'position', operator: 'in', values: ['pos_accountant'] },
          ],
        },
      }
    )

    expect(result).toEqual({ data: policyPayload, error: null })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/access-policies',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('lists access policies with an optional status filter', async () => {
    const payload = {
      object: 'list',
      data: [policyPayload],
      has_more: false,
      url: '/organizations/org_4XmK9wQr/access-policies',
    }
    const fetchMock = jsonFetch({ data: payload, error: null })

    const result = await client(fetchMock).accessPolicies.list(
      'org_4XmK9wQr',
      { status: 'active' }
    )

    expect(result).toEqual({ data: payload, error: null })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/access-policies?status=active',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('retrieves, updates, and deletes an access policy', async () => {
    const fetchMock = jsonFetch({ data: policyPayload, error: null })
    const sdk = client(fetchMock)

    await sdk.accessPolicies.retrieve('org_4XmK9wQr', 'apl_financeApprovers')
    await sdk.accessPolicies.update('org_4XmK9wQr', 'apl_financeApprovers', {
      status: 'paused',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/access-policies/apl_financeApprovers',
      expect.objectContaining({ method: 'GET' })
    )
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/access-policies/apl_financeApprovers',
      expect.objectContaining({ method: 'PATCH' })
    )

    const deleteMock = jsonFetch({
      data: {
        object: 'org_access_policy',
        id: 'apl_financeApprovers',
        deleted: true,
      },
      error: null,
    })
    const deleted = await client(deleteMock).accessPolicies.delete(
      'org_4XmK9wQr',
      'apl_financeApprovers'
    )
    expect(deleted.error).toBeNull()
    expect(deleteMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/access-policies/apl_financeApprovers',
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('previews and reconciles a policy', async () => {
    const fetchMock = jsonFetch({ data: reconciliationPayload, error: null })
    const sdk = client(fetchMock)

    const preview = await sdk.accessPolicies.preview(
      'org_4XmK9wQr',
      'apl_financeApprovers'
    )
    expect(preview).toEqual({ data: reconciliationPayload, error: null })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/access-policies/apl_financeApprovers/preview',
      expect.objectContaining({ method: 'POST' })
    )

    const reconcile = await sdk.accessPolicies.reconcile(
      'org_4XmK9wQr',
      'apl_financeApprovers'
    )
    expect(reconcile).toEqual({ data: reconciliationPayload, error: null })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/access-policies/apl_financeApprovers/reconcile',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('explains a policy for one member', async () => {
    const fetchMock = jsonFetch({ data: explanationPayload, error: null })

    const result = await client(fetchMock).accessPolicies.explain(
      'org_4XmK9wQr',
      'apl_financeApprovers',
      'mem_8Zx1'
    )

    expect(result).toEqual({ data: explanationPayload, error: null })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/organizations/org_4XmK9wQr/access-policies/apl_financeApprovers/explain?membership_id=mem_8Zx1',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('rejects invalid params without hitting the network', async () => {
    const fetchMock = jsonFetch({ data: null, error: null })

    const result = await client(fetchMock).accessPolicies.create(
      'org_4XmK9wQr',
      {
        name: '',
        target_group_id: 'grp_approvers',
        rule: {
          all: [
            { attribute: 'department', operator: 'in', values: ['dep_finance'] },
          ],
        },
      }
    )

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
