import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  createSessionClient: vi.fn(),
  preference: vi.fn(),
  retrieveIssue: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: mocks.session,
  isSignedSession: (session: unknown) => Boolean(session),
}))
vi.mock('@/lib/configuration', () => ({
  projectsApiUrl: () => 'https://api.example',
}))
vi.mock('@876/projects/session', () => ({
  createProjectsSessionClient: mocks.createSessionClient,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { preferences: { retrieve: mocks.preference } },
}))

import { visibleFavoriteIssues } from './issue-favorites.server.js'

const ok = <T>(data: T) => ({ data, error: null })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.session.mockResolvedValue({ accessToken: 'signed-viewer' })
  mocks.createSessionClient.mockReturnValue({
    issues: { retrieve: mocks.retrieveIssue },
  })
  mocks.preference.mockResolvedValue(ok({ value: [], revision: null }))
})

describe('private Favorite Issue titles', () => {
  it('returns only live Issues accepted by the viewer-bound API', async () => {
    mocks.preference.mockResolvedValue(
      ok({
        value: [
          'iss_allowed',
          'iss_archived',
          'iss_denied',
          'iss_missing',
          'iss_allowed',
        ],
        revision: 4,
      })
    )
    mocks.retrieveIssue
      .mockResolvedValueOnce(
        ok({
          id: 'iss_allowed',
          identifier: 'TEAM-1',
          title: 'Allowed',
          archivedAt: null,
        })
      )
      .mockResolvedValueOnce(
        ok({
          id: 'iss_archived',
          identifier: 'TEAM-2',
          title: 'Archived',
          archivedAt: 123,
        })
      )
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'projects/forbidden' },
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'projects/issue-not-found' },
      })
    expect(await visibleFavoriteIssues('org_1', 'usr_1')).toEqual([
      { id: 'iss_allowed', identifier: 'TEAM-1', title: 'Allowed' },
    ])
    expect(mocks.createSessionClient).toHaveBeenCalledWith({
      baseUrl: 'https://api.example',
      accessToken: 'signed-viewer',
    })
    expect(mocks.preference).toHaveBeenCalledWith(
      'org_1',
      'issues.favoriteIds',
      { userId: 'usr_1' }
    )
    expect(mocks.retrieveIssue).toHaveBeenCalledTimes(4)
  })

  it('never substitutes the service credential when no personal session exists', async () => {
    mocks.session.mockResolvedValueOnce({ accessToken: null })
    expect(await visibleFavoriteIssues('org_1', 'usr_1')).toEqual([])
    expect(mocks.preference).not.toHaveBeenCalled()
    expect(mocks.retrieveIssue).not.toHaveBeenCalled()
  })

  it('does not reuse any titles when a second viewer has no favorites', async () => {
    mocks.preference.mockResolvedValueOnce(
      ok({ value: ['iss_allowed'], revision: 2 })
    )
    mocks.retrieveIssue.mockResolvedValueOnce(
      ok({
        id: 'iss_allowed',
        identifier: 'TEAM-1',
        title: 'Private to first viewer',
        archivedAt: null,
      })
    )
    expect(await visibleFavoriteIssues('org_1', 'usr_1')).toHaveLength(1)
    expect(await visibleFavoriteIssues('org_1', 'usr_2')).toEqual([])
    expect(mocks.preference).toHaveBeenLastCalledWith(
      'org_1',
      'issues.favoriteIds',
      { userId: 'usr_2' }
    )
  })
})
