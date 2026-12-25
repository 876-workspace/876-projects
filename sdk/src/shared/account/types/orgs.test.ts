import { describe, expect, it } from 'vitest'

import { sdk876OrgMemberSchema } from './orgs.js'

/**
 * The exact payload `GET /organizations/{org_id}/members` returns, captured
 * from a running API rather than transcribed from the serializer.
 *
 * `sdk876OrgMemberSchema` is a `strictObject`, so a field the API adds is not
 * a backwards-compatible change to this client — it is a hard parse failure
 * that surfaces as `auth/invalid-response` and silently empties the member
 * directory for every caller. `position` did exactly that.
 */
const apiMember = {
  object: 'organization_member',
  id: 'mem_59a9a00efb334bbf93d32f6be97c21ae',
  user_id: 'user_example',
  role: 'super-admin',
  role_id: 'rol_80b29727b7584df0b538f7a16501ba8f',
  position: null,
  status: 'active',
  first_name: 'Alejandra',
  last_name: 'Reyes',
  email: 'alejandra@example.com',
  avatar: null,
  created_at: 1787897062,
}

describe('sdk876OrgMemberSchema', () => {
  it('accepts the organization member payload the API serializes', () => {
    expect(sdk876OrgMemberSchema.parse(apiMember)).toEqual(apiMember)
  })
})
