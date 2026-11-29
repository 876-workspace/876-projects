import { describe, expect, expectTypeOf, it } from 'vitest'
import { usersRetrieveDataSchema } from './platform.js'

describe('Core user projection', () => {
  it.each([
    { fields: {}, role: null, permissions: null },
    { fields: { role: null, permissions: null }, role: null, permissions: null },
    {
      fields: { role: 'admin', permissions: ['projects:read'] },
      role: 'admin',
      permissions: ['projects:read'],
    },
  ])('normalizes missing fields and preserves supplied values: $fields', ({
    fields,
    role,
    permissions,
  }) => {
    const user = usersRetrieveDataSchema.parse({
      id: 'usr_alejandra',
      workos_user_id: 'user_alejandra',
      email: 'alejandra@example.com',
      first_name: 'Alejandra',
      last_name: 'Reyes',
      avatar: null,
      avatar_file_id: null,
      status: 'active',
      banned: false,
      ...fields,
    })

    expect(user.role).toEqual(role)
    expect(user.permissions).toEqual(permissions)
    expectTypeOf(user.role).toEqualTypeOf<string | null>()
    expectTypeOf(user.permissions).toEqualTypeOf<string[] | null>()
  })
})
