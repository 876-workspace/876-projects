import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  reader: vi.fn(),
  retrieveIssue: vi.fn(),
  getPreference: vi.fn(),
  savePreference: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/features/projects/issue-favorites.server', () => ({
  favoriteIssueReader: mocks.reader,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    preferences: { retrieve: mocks.getPreference, set: mocks.savePreference },
  },
}))
import { PATCH } from './route.js'

const scope = { userId: 'usr_1', orgId: 'org_1' }
const issue = { id: 'iss_canonical', archivedAt: null }
const ok = <T>(data: T) => ({ data, error: null })
const error = (code: string) => ({ data: null, error: { code } })

function request(
  body: Record<string, unknown> = { issueId: 'TEAM-123', favorite: true }
) {
  return new Request('https://projects.example/api/issue-favorites', {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue(scope)
  mocks.reader.mockResolvedValue({ retrieve: mocks.retrieveIssue })
  mocks.retrieveIssue.mockResolvedValue(ok(issue))
  mocks.getPreference.mockResolvedValue(ok({ value: [], revision: null }))
  mocks.savePreference.mockResolvedValue(ok({ value: [issue.id] }))
})

describe('Issue Favorites mutation route', () => {
  it('anchors the workspace and the private preference owner to signed-in auth', async () => {
    const response = await PATCH(request())
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'issues',
      permission: 'issues.view',
    })
    expect(mocks.retrieveIssue).toHaveBeenCalledWith(
      'org_1',
      'TEAM-123',
      expect.any(Object)
    )
    expect(mocks.getPreference).toHaveBeenCalledWith(
      'org_1',
      'issues.favoriteIds',
      { userId: 'usr_1' }
    )
    expect(mocks.savePreference).toHaveBeenCalledWith(
      'org_1',
      'issues.favoriteIds',
      {
        value: ['iss_canonical'],
        scopeType: 'user',
        scopeId: 'usr_1',
        expectedRevision: 0,
      },
      { actorUserId: 'usr_1' }
    )

    mocks.auth.mockResolvedValue({ userId: 'usr_2', orgId: 'org_2' })
    expect((await PATCH(request())).status).toBe(200)
    expect(mocks.savePreference).toHaveBeenLastCalledWith(
      'org_2',
      'issues.favoriteIds',
      {
        value: ['iss_canonical'],
        scopeType: 'user',
        scopeId: 'usr_2',
        expectedRevision: 0,
      },
      { actorUserId: 'usr_2' }
    )
  })

  it('blocks impersonation, missing personal session, denied access, and archived issues', async () => {
    expect(
      (
        await PATCH(
          request({ issueId: 'IS-1', favorite: true, userId: 'other' })
        )
      ).status
    ).toBe(400)
    mocks.reader.mockResolvedValueOnce(null)
    expect((await PATCH(request())).status).toBe(401)
    mocks.retrieveIssue.mockResolvedValueOnce(error('projects/forbidden'))
    expect((await PATCH(request())).status).toBe(403)
    mocks.retrieveIssue.mockResolvedValueOnce(ok({ ...issue, archivedAt: 123 }))
    expect((await PATCH(request())).status).toBe(409)
    expect(mocks.savePreference).not.toHaveBeenCalled()
  })

  it('merges concurrent additions by retrying from the fresh personal revision', async () => {
    mocks.getPreference
      .mockResolvedValueOnce(ok({ value: ['iss_a'], revision: 2 }))
      .mockResolvedValueOnce(ok({ value: ['iss_a', 'iss_b'], revision: 3 }))
    mocks.savePreference.mockResolvedValueOnce(
      error('projects/preference-revision-conflict')
    )
    expect((await PATCH(request())).status).toBe(200)
    expect(mocks.savePreference.mock.calls.map(([, , body]) => body)).toEqual([
      {
        value: ['iss_a', 'iss_canonical'],
        scopeType: 'user',
        scopeId: 'usr_1',
        expectedRevision: 2,
      },
      {
        value: ['iss_a', 'iss_b', 'iss_canonical'],
        scopeType: 'user',
        scopeId: 'usr_1',
        expectedRevision: 3,
      },
    ])
  })

  it('unfavorites idempotently without reading the target or updating the Issue', async () => {
    mocks.getPreference.mockResolvedValueOnce(
      ok({ value: ['iss_a', issue.id], revision: 1 })
    )
    const remove = () => PATCH(request({ issueId: issue.id, favorite: false }))
    expect((await remove()).status).toBe(200)
    expect((await remove()).status).toBe(200)
    expect(mocks.retrieveIssue).not.toHaveBeenCalled()
    expect(mocks.savePreference).toHaveBeenCalledTimes(1)
    expect(mocks.savePreference.mock.calls[0]?.[2]?.value).toEqual(['iss_a'])
  })
})
