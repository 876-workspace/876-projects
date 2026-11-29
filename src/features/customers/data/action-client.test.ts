import { beforeEach, describe, expect, it, vi } from 'vitest'
import { projects } from '@/lib/clients/projects'
import { resolveActionClient } from './action-client'

const {
  requireAppAccess,
  requireProjectsContext,
  resolveTeamActorMembershipId,
} = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  requireProjectsContext: vi.fn(),
  resolveTeamActorMembershipId: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess,
  requireProjectsContext,
}))
vi.mock('@/lib/clients/projects', () => ({ projects: {} }))
vi.mock('@/lib/teams/actor', () => ({ resolveTeamActorMembershipId }))

describe('Customers server action access', () => {
  beforeEach(() => {
    requireAppAccess.mockResolvedValue(undefined)
    requireProjectsContext.mockResolvedValue({
      orgId: 'org_1',
      userId: 'usr_1',
    })
    resolveTeamActorMembershipId.mockResolvedValue('mem_1')
  })

  it('requires Customers and edit permission before resolving the actor', async () => {
    const denied = new Error('Access denied')
    requireAppAccess.mockRejectedValueOnce(denied)

    await expect(resolveActionClient('org_1', 'usr_1')).rejects.toBe(denied)
    expect(requireAppAccess).toHaveBeenCalledWith({
      module: 'customers',
      permission: 'projects.edit',
    })
    expect(requireProjectsContext).not.toHaveBeenCalled()
  })

  it.each([
    ['org_2', 'usr_1'],
    ['org_1', 'usr_2'],
  ])('rejects replay with action context %s/%s', async (orgId, userId) => {
    await expect(resolveActionClient(orgId, userId)).resolves.toBeNull()
    expect(resolveTeamActorMembershipId).not.toHaveBeenCalled()
  })

  it('uses the verified actor and membership for a matching session', async () => {
    await expect(resolveActionClient('org_1', 'usr_1')).resolves.toEqual({
      client: projects,
      organizationId: 'org_1',
      userId: 'usr_1',
      actorMembershipId: 'mem_1',
    })
    expect(resolveTeamActorMembershipId).toHaveBeenCalledWith('org_1', 'usr_1')
  })
})
