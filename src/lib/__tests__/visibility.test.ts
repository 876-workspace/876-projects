import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getIssueVisibility, listIssueCommentVisibility, listGoalCommentVisibility, setRecordVisibility } from '../visibility/index.js'

vi.mock('@/lib/clients/credential', () => ({
  getServiceCredential: () => ({
    headersFor: async () => ({
      data: { 'X-876-Service-Token': 'token_1' },
      error: null,
    }),
  }),
}))

const fetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('API_876_SECRET_KEY', '876_sk_test_key')
  vi.stubEnv('PROJECTS_API_URL', 'http://projects-api.test')
})

function envelope(data: unknown) {
  return {
    ok: true,
    json: () => Promise.resolve({ data, error: null }),
  }
}

describe('setRecordVisibility', () => {
  it('patches issue visibility and returns the confirmed flag', async () => {
    fetchMock.mockResolvedValue(
      envelope({ object: 'projects.issue', id: 'iss_1', clientVisible: true })
    )

    const result = await setRecordVisibility(
      'org_1',
      { kind: 'issue', issueRef: 'PRJ-1' },
      true
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'http://projects-api.test/v1/organizations/org_1/issues/PRJ-1/client-visibility',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ clientVisible: true }),
      })
    )
    expect(result).toEqual({
      data: { object: 'projects.issue', id: 'iss_1', clientVisible: true },
      error: null,
    })
  })

  it('sends the service token, never a session credential', async () => {
    fetchMock.mockResolvedValue(
      envelope({ object: 'x', id: 'iss_1', clientVisible: true })
    )

    await setRecordVisibility(
      'org_1',
      { kind: 'issue', issueRef: 'PRJ-1' },
      true
    )

    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<
      string,
      string
    >
    expect(headers['X-876-Service-Token']).toBe('token_1')
  })

  it('maps a missing record to 404', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: () =>
        Promise.resolve({
          data: null,
          error: { code: 'projects/issue-not-found', message: 'Missing.' },
        }),
    })

    const result = await setRecordVisibility(
      'org_1',
      { kind: 'issue', issueRef: 'PRJ-9' },
      true
    )

    expect(result.data).toBeNull()
    expect(result.error?.status).toBe(404)
  })

  it('fails closed when the service cannot be reached', async () => {
    fetchMock.mockRejectedValue(new Error('down'))

    const result = await setRecordVisibility(
      'org_1',
      { kind: 'issue', issueRef: 'PRJ-1' },
      true
    )

    expect(result.data).toBeNull()
    expect(result.error?.status).toBe(502)
  })
})

describe('visibility reads', () => {

  it('returns null when the flag cannot be read', async () => {
    fetchMock.mockRejectedValue(new Error('down'))

    await expect(getIssueVisibility('org_1', 'PRJ-1')).resolves.toBeNull()
  })

  it('maps issue comments to their flags', async () => {
    fetchMock.mockResolvedValue(
      envelope({
        object: 'list',
        data: [
          {
            object: 'projects.comment',
            id: 'cmt_1',
            tenantId: 'tnt_1',
            issueId: 'iss_1',
            authorUserId: null,
            body: 'Hello',
            createdAt: 1,
            updatedAt: 1,
            clientVisible: true,
          },
        ],
      })
    )

    await expect(listIssueCommentVisibility('org_1', 'PRJ-1')).resolves.toEqual(
      {
        cmt_1: true,
      }
    )
  })

  it('maps goal comments to their flags', async () => {
    fetchMock.mockResolvedValue(
      envelope({
        object: 'list',
        data: [
          {
            object: 'projects.goal-comment',
            id: 'cmt_2',
            goalId: 'ms_1',
            authorUserId: null,
            body: 'Hello',
            createdAt: 1,
            updatedAt: 1,
            clientVisible: false,
          },
        ],
      })
    )

    await expect(
      listGoalCommentVisibility('org_1', 'ms_1')
    ).resolves.toEqual({
      cmt_2: false,
    })
  })

  it('returns an empty map when comment flags cannot be read', async () => {
    fetchMock.mockRejectedValue(new Error('down'))

    await expect(listIssueCommentVisibility('org_1', 'PRJ-1')).resolves.toEqual(
      {}
    )
  })
})
