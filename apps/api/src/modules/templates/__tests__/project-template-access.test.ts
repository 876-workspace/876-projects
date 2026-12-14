import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { KnowledgeActor } from '../../software/index.js'

const ports = vi.hoisted(() => ({
  listReadableTeamIds: vi.fn(),
  isActiveTemplateTeamMember: vi.fn(),
  canCreateIssueForTeam: vi.fn(),
  assertTeamOwner: vi.fn(),
  canShareProjectSourceWithTemplateScope: vi.fn(),
  resolveProjectRow: vi.fn(),
  canReadProject: vi.fn(),
}))
vi.mock('../../teams/index.js', () => ({ ...ports, TeamOperationError: Error }))
vi.mock('../../projects/index.js', () => ports)
vi.mock('../../software/index.js', () => ({
  ...ports,
  effectiveTeamPrincipal: (actor: KnowledgeActor) => actor.teamPrincipal,
  canReadSharedScope: (actor: KnowledgeActor) =>
    actor.memberType === 'member' ||
    (actor.kind === 'service' && !actor.userId),
  isPlainService: (actor: KnowledgeActor) =>
    actor.kind === 'service' && !actor.userId,
  isEffectiveAdmin: (actor: KnowledgeActor) => actor.isAdmin === true,
}))

const { canAccessTemplate, canReadTemplateSource, templateAudience } =
  await import('../project-template-access.js')

const member: KnowledgeActor = {
  kind: 'person',
  userId: 'usr_a',
  delegatedProjectId: null,
  executionId: null,
  memberType: 'member',
  teamPrincipal: {
    kind: 'human',
    tenantId: 't',
    membershipId: 'm',
    activeMembership: true,
    activeAppAssignment: true,
    memberType: 'member',
    permissions: ['projects.view'],
  },
}

beforeEach(() => {
  vi.resetAllMocks()
  ports.isActiveTemplateTeamMember.mockResolvedValue(true)
  ports.canCreateIssueForTeam.mockResolvedValue(true)
  ports.assertTeamOwner.mockRejectedValue(new Error('non-owner'))
  ports.listReadableTeamIds.mockResolvedValue(['team-a'])
  ports.canReadProject.mockResolvedValue(true)
  ports.canShareProjectSourceWithTemplateScope.mockResolvedValue(true)
})

describe('scoped project templates', () => {
  it('limits the catalog to Workspace and joined Teams, and supports an exact Team filter', async () => {
    expect(await templateAudience(member)).toEqual({
      workspace: true,
      teamIds: ['team-a'],
    })
    expect(ports.listReadableTeamIds).toHaveBeenCalledWith(
      member.teamPrincipal,
      { membersOnly: true }
    )
    expect(await templateAudience(member, 'unrelated')).toEqual({
      workspace: false,
      teamIds: [],
    })
  })

  it('keeps a Team blueprint hidden from non-members even when they have projects.edit', async () => {
    const editor = {
      ...member,
      teamPrincipal: {
        ...member.teamPrincipal!,
        permissions: ['projects.edit'],
      },
    }
    ports.isActiveTemplateTeamMember.mockResolvedValue(false)
    expect(await canAccessTemplate(editor, 'unrelated', 'read')).toBe(false)
    expect(await canAccessTemplate(editor, 'unrelated', 'use')).toBe(false)
    expect(ports.canCreateIssueForTeam).not.toHaveBeenCalled()
  })

  it('separates read, use, and ownership, and permits Workspace editors to author', async () => {
    const editor = {
      ...member,
      teamPrincipal: {
        ...member.teamPrincipal!,
        permissions: ['projects.edit'],
      },
    }
    expect(await canAccessTemplate(member, 'team-a', 'read')).toBe(true)
    expect(await canAccessTemplate(member, 'team-a', 'use')).toBe(false)
    expect(await canAccessTemplate(editor, 'team-a', 'use')).toBe(true)
    expect(await canAccessTemplate(editor, 'team-a', 'manage')).toBe(false)
    expect(await canAccessTemplate(editor, null, 'manage')).toBe(true)
    ports.assertTeamOwner.mockResolvedValue(true)
    expect(await canAccessTemplate(editor, 'team-a', 'manage')).toBe(true)
  })

  it('keeps unattended services in shared scope and delegated credentials outside the catalog', async () => {
    const service: KnowledgeActor = {
      kind: 'service',
      userId: null,
      delegatedProjectId: null,
      executionId: null,
    }
    expect(await canAccessTemplate(service, null, 'read')).toBe(true)
    expect(await canAccessTemplate(service, 'team-a', 'read')).toBe(false)
    expect(
      await templateAudience({
        ...service,
        kind: 'agent',
        delegatedProjectId: 'prj_a',
      })
    ).toEqual({ workspace: false, teamIds: [] })
  })

  it('does not let a source be published to a broader template audience', async () => {
    ports.resolveProjectRow.mockResolvedValue({
      id: 'prj_a',
      visibility: 'organization',
    })
    ports.canShareProjectSourceWithTemplateScope.mockResolvedValue(false)
    expect(await canReadTemplateSource(member, 't', 'prj_a', null)).toBe(false)
    expect(ports.canShareProjectSourceWithTemplateScope).toHaveBeenCalledWith(
      't',
      'prj_a',
      null
    )
    ports.canShareProjectSourceWithTemplateScope.mockResolvedValue(true)
    expect(await canReadTemplateSource(member, 't', 'prj_a', 'team-a')).toBe(
      true
    )
    ports.resolveProjectRow.mockResolvedValue({
      id: 'prj_a',
      visibility: 'private',
    })
    expect(await canReadTemplateSource(member, 't', 'prj_a', 'team-a')).toBe(
      false
    )
  })
})
