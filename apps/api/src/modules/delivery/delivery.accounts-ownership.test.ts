import { beforeEach, describe, expect, it, vi } from 'vitest'

const rows = vi.hoisted(() => ({
  account: null as null | Record<string, unknown>,
  upserts: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
}))

vi.mock('./delivery.service.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 't1' }, error: null }),
}))
vi.mock('./delivery.accounts-repository.js', () => ({
  findAccountByRef: async () => rows.account,
  upsertAccount: async (params: Record<string, unknown>) => {
    rows.upserts.push(params)
    return { ...baseRow(), ...rows.account, ...params }
  },
  updateAccountByRef: async (
    _t: string,
    _r: string,
    params: Record<string, unknown>
  ) => {
    rows.updates.push(params)
    return { ...baseRow(), ...rows.account, ...params }
  },
}))

function baseRow() {
  return {
    id: 'a1',
    tenantId: 't1',
    accountRef: 'ref',
    ownerUserId: null,
    visibility: 'private',
    providerKey: 'anthropic',
    label: 'Claude',
    displayName: null,
    kind: 'subscription',
    planId: null,
    planLabel: null,
    status: 'active',
    renewsAt: null,
    renew: null,
    notes: null,
    trainsOnInputs: null,
    zeroRetention: null,
    createdAt: 1n,
    updatedAt: 1n,
  }
}

const input = {
  accountRef: 'ref',
  providerKey: 'anthropic',
  label: 'Claude',
  kind: 'subscription' as const,
}

describe('account names and ownership', () => {
  beforeEach(() => {
    rows.account = null
    rows.upserts = []
    rows.updates = []
  })

  it('refuses a name for an account nobody owns', async () => {
    const { upsertAccount } = await import('./delivery.accounts-service.js')
    rows.account = baseRow()
    const result = await upsertAccount(
      'org',
      { ...input, displayName: 're…@x.com' },
      'u1'
    )
    expect(result.error).not.toBeNull()
    expect(rows.upserts).toHaveLength(0)
  })

  it('stores a name for the owner', async () => {
    const { upsertAccount } = await import('./delivery.accounts-service.js')
    rows.account = { ...baseRow(), ownerUserId: 'u1' }
    const result = await upsertAccount(
      'org',
      { ...input, displayName: 're…@x.com' },
      'u1'
    )
    expect(result.error).toBeNull()
    expect(rows.upserts[0]).toMatchObject({ displayName: 're…@x.com' })
  })

  it('clears a name on an owned account', async () => {
    const { upsertAccount } = await import('./delivery.accounts-service.js')
    rows.account = { ...baseRow(), ownerUserId: 'u1', displayName: 're…@x.com' }
    const result = await upsertAccount(
      'org',
      { ...input, displayName: null },
      'u1'
    )
    expect(result.error).toBeNull()
    expect(rows.upserts[0]).toMatchObject({ displayName: null })
  })

  it('leaves a name alone when a user other than the owner asks to clear it', async () => {
    const { upsertAccount } = await import('./delivery.accounts-service.js')
    rows.account = { ...baseRow(), ownerUserId: 'u1', displayName: 're…@x.com' }
    await upsertAccount('org', { ...input, displayName: null }, 'u2')
    expect(rows.upserts[0]).not.toHaveProperty('displayName')
  })

  it('claims an unowned account once and refuses another claimant', async () => {
    const { claimAccount } = await import('./delivery.accounts-service.js')
    rows.account = baseRow()
    expect((await claimAccount('org', 'ref', 'u1')).error).toBeNull()
    expect(rows.updates[0]).toMatchObject({ ownerUserId: 'u1' })
    rows.account = { ...baseRow(), ownerUserId: 'u1' }
    expect((await claimAccount('org', 'ref', 'u1')).error).toBeNull()
    expect(rows.updates).toHaveLength(1)
    expect((await claimAccount('org', 'ref', 'u2')).error).not.toBeNull()
    expect((await claimAccount('org', 'ref', null)).error).not.toBeNull()
  })
})
