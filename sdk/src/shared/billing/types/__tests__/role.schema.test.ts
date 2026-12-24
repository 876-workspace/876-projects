import { describe, expect, it } from 'vitest'

import {
  RoleDeletedSchema,
  RoleListSchema,
  RoleSchema,
} from '../role.schema.js'

function role(overrides: Record<string, unknown> = {}) {
  return {
    object: 'billing_role',
    id: 'Role_2kL9mN4q',
    slug: 'accounts_payable',
    name: 'Accounts payable',
    description: 'Records supplier bills and payments.',
    permissions: ['billing:access', 'purchases:read', 'purchases:write'],
    isSystem: false,
    isDefault: false,
    memberCount: 3,
    createdAt: 1_764_000_000,
    updatedAt: 1_764_000_100,
    ...overrides,
  }
}

describe('RoleSchema', () => {
  it('rejects a wrong object discriminator', () => {
    expect(
      RoleSchema.safeParse(role({ object: 'billing_member' })).success
    ).toBe(false)
  })

  it('rejects an empty id', () => {
    expect(RoleSchema.safeParse(role({ id: '' })).success).toBe(false)
  })

  it('rejects a fractional memberCount', () => {
    expect(RoleSchema.safeParse(role({ memberCount: 1.5 })).success).toBe(false)
  })

  it('rejects an unknown field so a server change cannot pass unnoticed', () => {
    expect(RoleSchema.safeParse({ ...role(), tenantId: 't_1' }).success).toBe(
      false
    )
  })
})

describe('RoleListSchema', () => {
  it('rejects a list whose item is not a role', () => {
    expect(
      RoleListSchema.safeParse({
        object: 'list',
        data: [{ object: 'billing_member', id: 'Member_1' }],
        has_more: false,
        total_count: 1,
        url: '/api/v1/roles',
      }).success
    ).toBe(false)
  })
})

describe('RoleCreatedSchema and RoleDeletedSchema', () => {
  it('rejects a tombstone claiming deleted: false', () => {
    expect(
      RoleDeletedSchema.safeParse({
        object: 'billing_role',
        id: 'Role_1',
        deleted: false,
      }).success
    ).toBe(false)
  })
})
