import { afterEach, expect, it, vi } from 'vitest'
import { providers } from '../../../providers/index.js'
const mocks = vi.hoisted(() => ({ pending: vi.fn(), people: vi.fn() }))
vi.mock('../docs.approval.repository.js', () => ({
  pendingApproval: mocks.pending,
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.people,
}))
import { approvalDetail } from '../docs.approval-detail.js'

afterEach(() => vi.restoreAllMocks())
it('exposes when the pending revision was written without changing the last approval', async () => {
  mocks.pending.mockResolvedValue({ id: 'pending', createdAt: 123n })
  expect(
    await approvalDetail('org', 'tenant', 'project', 'page', null)
  ).toEqual({
    awaiting: true,
    since: 123,
    approvedBy: null,
    approvedAt: null,
  })
})
it('resolves the recorded membership to the person’s name', async () => {
  mocks.pending.mockResolvedValue(null)
  mocks.people.mockResolvedValue([
    { membershipId: 'membership', userId: 'user' },
  ])
  const client = {
    users: {
      retrieve: vi.fn(async () => ({
        data: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          email: 'ada@example.test',
        },
        error: null,
      })),
    },
  }
  vi.spyOn(providers.identity, 'createHostPlatformClient').mockReturnValue(
    client as unknown as ReturnType<
      typeof providers.identity.createHostPlatformClient
    >
  )
  expect(
    await approvalDetail('org', 'tenant', 'project', 'page', {
      publishedByMembershipId: 'membership',
      publishedAt: 456n,
    })
  ).toEqual({
    awaiting: false,
    since: null,
    approvedBy: { id: 'membership', name: 'Ada Lovelace' },
    approvedAt: 456,
  })
  expect(client.users.retrieve).toHaveBeenCalledWith({ id: 'user' })
})
