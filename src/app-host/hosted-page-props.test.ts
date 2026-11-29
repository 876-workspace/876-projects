import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: vi.fn(async () => ({
    orgId: 'org_1',
    userId: 'u_1',
  })),
}))
vi.mock('@/lib/clients/projects', () => ({ projects: { marker: 'client' } }))
const actor = vi.hoisted(() => ({ id: 'mem_1' as string | null }))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: vi.fn(async () => actor.id),
}))

import { resolveHostedPageProps } from './hosted-page-props'

describe('resolveHostedPageProps', () => {
  it('returns the session context, membership, query and SDK client', async () => {
    const props = await resolveHostedPageProps(Promise.resolve({ a: '1' }))
    expect(props).toMatchObject({
      organizationId: 'org_1',
      userId: 'u_1',
      actorMembershipId: 'mem_1',
      searchParams: { a: '1' },
      client: { marker: 'client' },
    })
    expect(Object.isFrozen(props.searchParams)).toBe(true)
  })
  it('omits the membership when none resolves', async () => {
    actor.id = null
    const props = await resolveHostedPageProps(Promise.resolve({}))
    expect('actorMembershipId' in props).toBe(false)
  })
})
