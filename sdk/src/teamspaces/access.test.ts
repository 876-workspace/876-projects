import { describe, expect, it } from 'vitest'
import { canDiscoverDocsTeamspace } from './access.js'
import type { DocsTeamspace } from './contracts.js'

const teamspace = {
  object: 'projects.docs-teamspace',
  id: 'ts1',
  tenantId: 't1',
  name: 'Engineering Docs',
  slug: 'engineering-docs',
  description: null,
  icon: null,
  accessMode: 'open',
  allowGuests: false,
  status: 'active',
  isDefault: false,
  createdByMembershipId: 'm1',
  createdAt: 1,
  updatedAt: 1,
  archivedAt: null,
} satisfies DocsTeamspace

const member = {
  tenantId: 't1',
  membershipId: 'm1',
  activeMembership: true,
  activeAppAssignment: true,
  memberType: 'member' as const,
}

describe('Docs Teamspace navigation access', () => {
  it('lets eligible members discover Open spaces and hides Closed/Private spaces from non-members', () => {
    expect(canDiscoverDocsTeamspace(member, teamspace, false)).toBe(true)
    expect(canDiscoverDocsTeamspace(member, { ...teamspace, accessMode: 'closed' }, false)).toBe(false)
    expect(canDiscoverDocsTeamspace(member, { ...teamspace, accessMode: 'private' }, false)).toBe(false)
    expect(canDiscoverDocsTeamspace(member, { ...teamspace, accessMode: 'private' }, true)).toBe(true)
  })

  it('requires Projects access and explicit guest allowance', () => {
    expect(canDiscoverDocsTeamspace({ ...member, activeAppAssignment: false }, teamspace, true)).toBe(false)
    expect(canDiscoverDocsTeamspace({ ...member, memberType: 'guest' }, teamspace, true)).toBe(false)
    expect(canDiscoverDocsTeamspace({ ...member, memberType: 'guest' }, { ...teamspace, allowGuests: true }, true)).toBe(true)
  })
})
