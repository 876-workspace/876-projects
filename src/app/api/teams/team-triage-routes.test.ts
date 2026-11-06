import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  resolveActor: vi.fn(),
  list: vi.fn(),
  count: vi.fn(),
  accept: vi.fn(),
  decline: vi.fn(),
  duplicate: vi.fn(),
  snooze: vi.fn(),
  update: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiPermission: mocks.requirePermission,
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.resolveActor,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    teams: { update: mocks.update },
    teamTriage: {
      list: mocks.list,
      count: mocks.count,
      accept: mocks.accept,
      decline: mocks.decline,
      duplicate: mocks.duplicate,
      snooze: mocks.snooze,
    },
  },
}))

const { GET: list } = await import('./[teamId]/triage/route.js')
const { GET: count } = await import('./[teamId]/triage/count/route.js')
const { POST: act } =
  await import('./[teamId]/triage/[issueRef]/[action]/route.js')
const { PATCH: patchTeam } = await import('./[teamId]/route.js')

const ctx = (action?: string) => ({
  params: Promise.resolve({ teamId: 'team1', issueRef: 'T-1', action }),
})
const post = (body: unknown) =>
  new NextRequest('http://localhost/x', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
const ok = { data: { ok: true }, error: null }
const options = { actorMembershipId: 'mem1' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requirePermission.mockResolvedValue({ orgId: 'org1', userId: 'user1' })
  mocks.resolveActor.mockResolvedValue('mem1')
})

describe('Team triage BFF routes', () => {
  it('reads with projects.view and forwards the acting Membership', async () => {
    mocks.list.mockResolvedValue({
      data: { items: [], count: 0, hasMore: false },
      error: null,
    })
    mocks.count.mockResolvedValue({ data: { count: 2 }, error: null })
    expect((await list(new Request('http://localhost/x'), ctx()))?.status).toBe(
      200
    )
    expect(mocks.requirePermission).toHaveBeenCalledWith('projects.view')
    expect(mocks.list).toHaveBeenCalledWith('org1', 'team1', {}, options)
    expect((await count(new Request('http://localhost/x'), ctx()))?.status).toBe(
      200
    )
    expect(mocks.count).toHaveBeenCalledWith('org1', 'team1', options)
  })

  it('writes with projects.edit and forwards each action', async () => {
    for (const name of ['accept', 'decline', 'duplicate', 'snooze'] as const)
      mocks[name].mockResolvedValue(ok)
    expect(
      (await act(post({ assigneeUserId: 'u2' }), ctx('accept')))?.status
    ).toBe(200)
    expect(mocks.requirePermission).toHaveBeenCalledWith('projects.edit')
    expect(mocks.accept).toHaveBeenCalledWith(
      'org1',
      'team1',
      'T-1',
      { assigneeUserId: 'u2' },
      options
    )
    await act(post({ reason: 'No' }), ctx('decline'))
    expect(mocks.decline).toHaveBeenCalledWith(
      'org1',
      'team1',
      'T-1',
      { reason: 'No' },
      options
    )
    await act(post({ canonicalIssueRef: 'T-2' }), ctx('duplicate'))
    expect(mocks.duplicate).toHaveBeenCalledWith(
      'org1',
      'team1',
      'T-1',
      { canonicalIssueRef: 'T-2' },
      options
    )
    await act(post({ until: 99 }), ctx('snooze'))
    expect(mocks.snooze).toHaveBeenCalledWith(
      'org1',
      'team1',
      'T-1',
      { until: 99 },
      options
    )
  })

  it('rejects a decline without a reason and unknown actions', async () => {
    expect((await act(post({ reason: ' ' }), ctx('decline')))?.status).toBe(422)
    expect(mocks.decline).not.toHaveBeenCalled()
    expect((await act(post({}), ctx('delete')))?.status).toBe(404)
  })

  it('returns 503 without calling the API when the Membership is unresolved', async () => {
    mocks.resolveActor.mockResolvedValue(null)
    expect((await list(new Request('http://localhost/x'), ctx()))?.status).toBe(
      503
    )
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('maps API errors and passes Team triage settings', async () => {
    mocks.accept.mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden', message: 'no' },
    })
    expect((await act(post({}), ctx('accept')))?.status).toBe(403)
    mocks.update.mockResolvedValue({ data: { id: 'team1' }, error: null })
    const response = await patchTeam(
      new NextRequest('http://localhost/x', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          triageEnabled: true,
          triageRotationUserIds: ['u1', 'u2'],
        }),
      }),
      ctx()
    )
    expect(response?.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith(
      'org1',
      'team1',
      { triageEnabled: true, triageRotationUserIds: ['u1', 'u2'] },
      options
    )
  })
})
