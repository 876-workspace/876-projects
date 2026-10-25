import { describe, expect, it, vi } from 'vitest'
import {
  canReadTeam,
  canDiscoverTeam,
  canManageTeam,
  canJoinTeam,
  canCreateTeamIssue,
  canReadIssue,
  canEditIssue,
  canMoveIssue,
  canReadProject,
  canDiscoverOwnerlessTeam,
  filterReadableTeamIds,
  filterReadableIssueIds,
  resolveAccessMode,
  effectiveRole,
  withoutSource,
  resolveHistoricalIdentity,
  summarizeIdentityField,
  planGroupSync,
  previewGroupUnbind,
  resolveAgentPolicy,
  resolveGuidance,
  createTeamSchema,
  updateTeamSchema,
  type AccessTeam,
  type HumanPrincipal,
  type MembershipSource,
  planProjectTeamMigration,
} from './index.js'

const human: HumanPrincipal = {
  kind: 'human',
  tenantId: 't1',
  membershipId: 'm1',
  activeMembership: true,
  activeAppAssignment: true,
  memberType: 'member',
  permissions: [],
}
const team: AccessTeam = {
  id: 'a',
  tenantId: 't1',
  accessMode: 'open',
  nonMemberAccess: 'contribute',
  allowGuests: false,
  status: 'active',
}
describe('Team authorization foundation', () => {
  it.each([
    ['open', null, true, true],
    ['open', 'member', true, true],
    ['closed', null, false, true],
    ['closed', 'member', true, true],
    ['private', null, false, false],
    ['private', 'member', true, true],
  ] as const)(
    '%s membership %s: read/discovery',
    (accessMode, role, read, discover) => {
      expect(canReadTeam(human, { ...team, accessMode, role })).toBe(read)
      expect(canDiscoverTeam(human, { ...team, accessMode, role })).toBe(
        discover
      )
    }
  )
  it.each(['activeMembership', 'activeAppAssignment'] as const)(
    'requires %s even for owners',
    (key) => {
      expect(
        canReadTeam({ ...human, [key]: false }, { ...team, role: 'owner' })
      ).toBe(false)
      expect(
        canManageTeam({ ...human, [key]: false }, { ...team, role: 'owner' })
      ).toBe(false)
    }
  )
  it('rejects cross-tenant grants and memberships', () => {
    expect(
      canReadTeam({ ...human, tenantId: 't2' }, { ...team, role: 'owner' })
    ).toBe(false)
    expect(
      canReadIssue(
        { ...human, tenantId: 't2' },
        {
          id: 'i',
          tenantId: 't1',
          team,
          grant: { membershipId: 'm1', permission: 'edit' },
        },
        100
      )
    ).toBe(false)
  })
  it('guests require explicit access, a permitted Team, and cannot own/self-join', () => {
    const guest = { ...human, memberType: 'guest' as const }
    expect(canReadTeam(guest, team)).toBe(false)
    expect(canReadTeam(guest, { ...team, allowGuests: true })).toBe(false)
    expect(
      canReadTeam(guest, { ...team, allowGuests: true, role: 'member' })
    ).toBe(true)
    expect(canReadTeam(guest, { ...team, role: 'member' })).toBe(false)
    expect(
      canManageTeam(guest, { ...team, allowGuests: true, role: 'owner' })
    ).toBe(false)
    expect(canJoinTeam(guest, { ...team, allowGuests: true })).toBe(false)
  })
  it('unknown member types receive no implicit organization-wide access', () => {
    expect(canReadTeam({ ...human, memberType: 'unknown' }, team)).toBe(false)
    expect(canJoinTeam({ ...human, memberType: 'unknown' }, team)).toBe(false)
  })
  it('view/comment nonmembers cannot create work', () => {
    expect(
      canCreateTeamIssue(human, { ...team, nonMemberAccess: 'view' })
    ).toBe(false)
    expect(
      canCreateTeamIssue(human, { ...team, nonMemberAccess: 'comment' })
    ).toBe(false)
    expect(canCreateTeamIssue(human, team)).toBe(true)
    expect(canEditIssue(human, { id: 'i', tenantId: 't1', team }, 100)).toBe(
      false
    )
  })
  it('retired Teams preserve reads and management but reject work and joining', () => {
    const retired = { ...team, status: 'retired' as const }
    expect(canReadTeam(human, retired)).toBe(true)
    expect(canCreateTeamIssue(human, retired)).toBe(false)
    expect(canJoinTeam(human, retired)).toBe(false)
    expect(canManageTeam(human, { ...retired, role: 'owner' })).toBe(true)
  })
  it('private parent restrictions fail closed', () => {
    expect(canReadTeam(human, { ...team, parentTeamId: 'parent' })).toBe(false)
    expect(
      canReadTeam(human, {
        ...team,
        parentTeamId: 'parent',
        parentReadable: false,
      })
    ).toBe(false)
    expect(
      canReadTeam(human, {
        ...team,
        parentTeamId: 'parent',
        parentReadable: true,
      })
    ).toBe(true)
  })
  it('administrative recovery metadata does not grant content', () => {
    const admin = { ...human, permissions: ['teams.claim-ownership'] }
    const privateTeam = { ...team, accessMode: 'private' as const }
    expect(canDiscoverOwnerlessTeam(admin, privateTeam, true)).toBe(true)
    expect(canDiscoverOwnerlessTeam(admin, privateTeam, false)).toBe(false)
    expect(canReadTeam(admin, privateTeam)).toBe(false)
  })
  it('grants expose the Issue only, respect expiration/revocation, and never imply Team access', () => {
    const hidden = { ...team, accessMode: 'private' as const }
    const issue = {
      id: 'i',
      tenantId: 't1',
      team: hidden,
      grant: {
        membershipId: 'm1',
        permission: 'view' as const,
        expiresAt: 101,
      },
    }
    expect(canReadIssue(human, issue, 100)).toBe(true)
    expect(canEditIssue(human, issue, 100)).toBe(false)
    expect(
      canMoveIssue(
        human,
        { ...issue, grant: { ...issue.grant, permission: 'edit' } },
        team,
        100
      )
    ).toBe(false)
    expect(canReadTeam(human, hidden)).toBe(false)
    expect(canReadIssue(human, issue, 101)).toBe(false)
    expect(
      canReadIssue(
        human,
        { ...issue, grant: { ...issue.grant, revokedAt: 99 } },
        100
      )
    ).toBe(false)
  })
  it('agent access is explicit, scoped, and independent of the installer', () => {
    const agent = {
      kind: 'agent' as const,
      tenantId: 't1',
      id: 'ag',
      active: true,
      teams: {},
    }
    expect(canReadTeam(agent, team)).toBe(false)
    expect(canReadTeam({ ...agent, teams: { a: 'view' } }, team)).toBe(true)
    expect(canCreateTeamIssue({ ...agent, teams: { a: 'view' } }, team)).toBe(
      false
    )
    expect(
      canReadTeam({ ...agent, active: false, teams: { a: 'edit' } }, team)
    ).toBe(false)
  })
  it('audit records differences without enforcing them', () => {
    const onDifference = vi.fn()
    expect(
      resolveAccessMode({
        currentAllowed: true,
        teamAllowed: false,
        audit: true,
        enforce: false,
        onDifference,
      })
    ).toBe(true)
    expect(onDifference).toHaveBeenCalledWith({
      currentAllowed: true,
      teamAllowed: false,
    })
    expect(
      resolveAccessMode({
        currentAllowed: true,
        teamAllowed: false,
        audit: true,
        enforce: true,
      })
    ).toBe(false)
  })
  it('mixed-visibility Project sentinel is absent from the authorized work projection', () => {
    const sentinel = 'TEAM_PRIVATE_SENTINEL_876'
    const privateTeam = { ...team, id: 'b', accessMode: 'private' as const }
    const project = {
      tenantId: 't1',
      collaboratorRole: 'viewer' as const,
      teams: [team, privateTeam],
    }
    const issues = [
      { id: 'i1', tenantId: 't1', team, title: 'Visible' },
      { id: 'i2', tenantId: 't1', team: privateTeam, title: sentinel },
    ]
    expect(canReadProject(human, project)).toBe(true)
    const readable = filterReadableIssueIds(human, issues, 100)
    const projection = {
      teamIds: filterReadableTeamIds(human, project.teams),
      issues: issues.filter((i) => readable.includes(i.id)),
    }
    expect(JSON.stringify(projection)).not.toContain(sentinel)
    expect(projection.teamIds).toEqual(['a'])
    expect(projection.issues).toHaveLength(1)
  })
  it('leaves non-open creation gating to the flag-aware API', () => {
    // The contract accepts every access mode; the API rejects closed/private
    // Teams unless the organization's rollout flags and entitlements allow them.
    expect(
      createTeamSchema.safeParse({
        name: 'Secret',
        key: 'SEC',
        slug: 'secret',
        accessMode: 'private',
      }).success
    ).toBe(true)
  })
  it('partial updates preserve omitted access settings and reject empty updates', () => {
    expect(updateTeamSchema.parse({ name: 'Renamed' })).toEqual({
      name: 'Renamed',
    })
    expect(updateTeamSchema.safeParse({}).success).toBe(false)
  })
})

describe('membership provenance and Group sync', () => {
  const direct: MembershipSource = {
    sourceType: 'direct',
    sourceId: '',
    grantedRole: 'member',
  }
  const group: MembershipSource = {
    sourceType: 'org_group',
    sourceId: 'g',
    grantedRole: 'member',
  }
  it('removes only the matching source', () => {
    expect(
      effectiveRole(withoutSource([direct, group], 'org_group', 'g'))
    ).toBe('member')
    expect(effectiveRole(withoutSource([group], 'org_group', 'g'))).toBe(null)
    expect(
      withoutSource([group, { ...group, sourceId: 'g2' }], 'org_group', 'g')
    ).toEqual([{ ...group, sourceId: 'g2' }])
  })
  it('owners are stronger, and Group synchronization never grants ownership', () => {
    expect(effectiveRole([{ ...group, grantedRole: 'owner' }])).toBe('member')
    expect(effectiveRole([group, { ...direct, grantedRole: 'owner' }])).toBe(
      'owner'
    )
  })
  it('never treats an upstream failure as an empty group', () => {
    expect(
      planGroupSync({ status: 'unavailable', groupId: 'g' }, ['m1', 'm2'])
    ).toEqual({ status: 'unavailable', add: [], remove: [] })
    expect(
      planGroupSync(
        {
          status: 'complete',
          groupId: 'g',
          capturedAt: 100,
          members: [
            {
              membershipId: 'm1',
              activeMembership: true,
              activeAppAssignment: true,
              memberType: 'unknown',
            },
          ],
        },
        ['m1']
      )
    ).toEqual({ status: 'unavailable', add: [], remove: [] })
  })
  it('sync is idempotent and excludes guests and absent app entitlements', () => {
    const eligible = {
      membershipId: 'm1',
      activeMembership: true,
      activeAppAssignment: true,
      memberType: 'member' as const,
    }
    const snapshot = {
      status: 'complete' as const,
      groupId: 'g',
      capturedAt: 100,
      members: [
        eligible,
        eligible,
        { ...eligible, membershipId: 'guest', memberType: 'guest' as const },
        { ...eligible, membershipId: 'no-app', activeAppAssignment: false },
      ],
    }
    expect(planGroupSync(snapshot, ['old'])).toEqual({
      status: 'ready',
      add: ['m1'],
      remove: ['old'],
    })
    expect(planGroupSync(snapshot, ['m1'])).toEqual({
      status: 'ready',
      add: [],
      remove: [],
    })
  })
  it('unbinding previews retention and explicit conversion', () => {
    const memberships = [
      { membershipId: 'only', sources: [group] },
      { membershipId: 'both', sources: [direct, group] },
    ]
    expect(
      previewGroupUnbind('g', memberships, 'remove_group_sourced')
        .loseMembership
    ).toEqual(['only'])
    expect(
      previewGroupUnbind('g', memberships, 'convert_to_direct')
    ).toMatchObject({
      loseMembership: [],
      convertedToDirect: ['only'],
      otherSources: ['both'],
    })
  })
})

describe('historical identity audit', () => {
  const directory = {
    memberships: [
      { id: 'm1', userId: 'u1', status: 'active' },
      { id: 'm2', userId: 'u2', status: 'suspended' },
    ],
    syntheticPrincipals: ['system'],
    automationPrincipals: ['automation:import'],
  }
  it.each([
    ['m1', 'Core Membership ID', 'm1'],
    ['u1', 'Core User ID', 'm1'],
    ['u2', 'Core User ID', 'm2'],
    ['system', 'Synthetic principal', null],
    ['automation:import', 'Automation principal', null],
    ['unknown', 'Unresolvable', null],
  ])(
    'classifies %s without rewriting authorship',
    (value, classification, membershipId) => {
      expect(resolveHistoricalIdentity(value, directory)).toEqual({
        classification,
        membershipId,
      })
    }
  )
  it('blocks ambiguous users instead of choosing a membership', () => {
    expect(
      resolveHistoricalIdentity('u1', {
        memberships: [
          ...directory.memberships,
          { id: 'm3', userId: 'u1', status: 'active' },
        ],
      })
    ).toEqual({ classification: 'Unknown', membershipId: null })
  })
  it('counts rows rather than distinct values and retains unresolved samples', () => {
    expect(
      summarizeIdentityField({
        table: 'issues',
        field: 'assignee',
        directory,
        values: [
          { value: 'u1', count: 5 },
          { value: 'unknown', count: 2 },
          { value: 'system', count: 1 },
        ],
      })
    ).toMatchObject({
      rowCount: 8,
      membershipResolvableCount: 5,
      userOnlyCount: 5,
      unresolvedCount: 2,
      syntheticCount: 1,
      sampleUnresolvedValues: ['unknown'],
    })
  })
})
describe('AI inheritance', () => {
  it('guidance can override, security can only narrow', () => {
    expect(resolveGuidance([{ style: 'org' }, { style: 'team' }])).toEqual({
      style: 'team',
    })
    expect(
      resolveAgentPolicy([
        { allow: ['read', 'write', 'export'], deny: ['export'] },
        { allow: ['read', 'export'] },
        { allow: ['read', 'write', 'export'] },
      ])
    ).toEqual(['read'])
    expect(
      resolveAgentPolicy([{ deny: ['write'] }, { allow: ['read'] }])
    ).toEqual([])
  })
})

describe('audited Project-to-Team migration plan', () => {
  const directory = {
    memberships: [
      { id: 'm1', userId: 'u1', status: 'active' },
      { id: 'm2', userId: 'u2', status: 'active' },
      { id: 'm3', userId: 'u3', status: 'active' },
    ],
  }
  const eligible = directory.memberships.map((m) => ({
    membershipId: m.id,
    memberType: 'member' as const,
    active: true,
  }))
  const legacy = {
    id: 'p1',
    name: 'Console',
    key: 'CON',
    slug: 'console',
    leadUserId: 'u1',
    nextIssueNumber: 143,
    members: [
      { userId: 'u1', role: 'lead' },
      { userId: 'm2', role: 'member' },
      { userId: 'u3', role: 'viewer' },
    ],
    issues: [{ id: 'i1', number: 142, identifier: 'CON-142' }],
  }
  it('maps human relationships without adding viewers to Teams or changing Issue identities', () => {
    const result = planProjectTeamMigration(legacy, directory, eligible)
    expect(result.ready).toBe(true)
    expect(result.leadMembershipId).toBe('m1')
    expect(result.team.nextIssueNumber).toBe(143)
    expect(result.issues).toEqual(legacy.issues)
    expect(result.memberships).toEqual([
      {
        membershipId: 'm1',
        role: 'owner',
        sourceType: 'migration',
        sourceId: 'p1',
      },
      {
        membershipId: 'm2',
        role: 'member',
        sourceType: 'migration',
        sourceId: 'p1',
      },
    ])
    expect(result.collaborators).toEqual([
      { membershipId: 'm1', role: 'lead' },
      { membershipId: 'm2', role: 'editor' },
      { membershipId: 'm3', role: 'viewer' },
    ])
  })
  it('reports unsafe counters, unresolved identities and missing active owners', () => {
    const result = planProjectTeamMigration(
      {
        ...legacy,
        nextIssueNumber: 142,
        members: [{ userId: 'unknown', role: 'lead' }],
      },
      directory,
      eligible
    )
    expect(result.ready).toBe(false)
    expect(result.blockers.join('\n')).toContain('cannot resolve Membership')
    expect(result.blockers.join('\n')).toContain('no eligible active owner')
    expect(result.blockers.join('\n')).toContain('Counter 142')
  })
  it('requires explicit guest policy review rather than silently converting a guest lead', () => {
    const result = planProjectTeamMigration(
      legacy,
      directory,
      eligible.map((m) =>
        m.membershipId === 'm1' ? { ...m, memberType: 'guest' } : m
      )
    )
    expect(result.ready).toBe(false)
    expect(result.memberships.some((m) => m.membershipId === 'm1')).toBe(false)
    expect(result.blockers.join('\n')).toContain('allowGuests review')
  })
  it('preserves strongest roles when old references identify the same member twice', () => {
    const result = planProjectTeamMigration(
      {
        ...legacy,
        members: [...legacy.members, { userId: 'm1', role: 'viewer' }],
      },
      directory,
      eligible
    )
    expect(
      result.memberships.filter((m) => m.membershipId === 'm1')
    ).toHaveLength(1)
    expect(
      result.collaborators.find((m) => m.membershipId === 'm1')?.role
    ).toBe('lead')
  })
})
