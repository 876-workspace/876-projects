import { describe, expect, it } from 'vitest'

import { sdk876AppMembershipSchema } from './app-memberships.js'

const base = {
  object: 'app_membership',
  id: 'asg_1',
  organization_id: 'org_1',
  user_id: 'user_1',
  membership_id: 'mem_1',
  app_id: 'rap_1',
  app_slug: '876-projects',
  app_name: '876 Projects',
  status: 'active',
  assigned: true,
  entitled: true,
  app_role: null,
  permission_grants: [],
  permission_denies: [],
  effective_permissions: ['issues.read'],
  title: null,
  attributes: null,
  assigned_by: null,
  assigned_at: 1,
  last_access_at: null,
  revoked_at: null,
  created_at: 1,
  updated_at: 1,
}

describe('sdk876AppMembershipSchema', () => {

  it('stays strict about fields Core does not define', () => {
    expect(
      sdk876AppMembershipSchema.safeParse({ ...base, surprise: true }).success
    ).toBe(false)
  })
})
