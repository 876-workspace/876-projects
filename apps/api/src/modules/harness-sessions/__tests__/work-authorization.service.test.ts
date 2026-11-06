import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  issue: vi.fn(),
  list: vi.fn(),
  record: vi.fn(),
}))
vi.mock('../harness-session.service.js', () => ({
  retrieveSession: mocks.session,
}))
vi.mock('../../issues/index.js', () => ({ retrieve: mocks.issue }))
vi.mock('../work-authorization.repository.js', () => ({
  listAuthorization: mocks.list,
  recordAuthorization: mocks.record,
}))
const service = await import('../work-authorization.service.js')

beforeEach(() => {
  vi.resetAllMocks()
  mocks.session.mockImplementation(async (_org, id) => ({
    data: {
      id,
      tenantId: 'tenant-a',
      projectId: 'project-a',
      externalSessionId: `native-${id}`,
      status: 'active',
    },
    error: null,
  }))
  mocks.issue.mockResolvedValue({
    data: { id: 'issue-a', projectId: 'project-a' },
    error: null,
  })
  mocks.list.mockImplementation(async (_tenant, nativeId) => [
    {
      id: `event-${nativeId}`,
      sessionId: nativeId,
      at: 1000,
      authorizedActions:
        nativeId === 'native-session-a' ? ['record'] : ['implement'],
      prohibitions: [],
      revokes: [],
      liftProhibitions: [],
      source: 'user',
      evidenceQuote: 'Implement the authorized work.',
    },
  ])
})

describe('durable work authorization', () => {
  it('preserves completed-session evidence while rejecting new grants', async () => {
    mocks.session.mockResolvedValue({
      data: {
        id: 'session-a',
        tenantId: 'tenant-a',
        projectId: 'project-a',
        externalSessionId: 'native-session-a',
        status: 'completed',
      },
      error: null,
    })
    expect(
      (await service.currentAuthorization('org-a', 'session-a', 'issue-a'))
        .error
    ).toBeNull()
    const result = await service.recordAuthorization('org-a', 'session-a', {
      issueId: 'issue-a',
      sourceRef: 'late-grant',
      authorizedActions: ['implement'],
      prohibitions: [],
      evidenceQuote: 'Implement this.',
      source: 'user',
    })
    expect(result.error?.code).toBe(
      'projects/authorization-context-unavailable'
    )
    expect(mocks.record).not.toHaveBeenCalled()
  })
  it('isolates native sessions for the same Issue and restores permission on repeated reads', async () => {
    const a = await service.currentAuthorization(
      'org-a',
      'session-a',
      'PROJ-728'
    )
    const b = await service.currentAuthorization(
      'org-a',
      'session-b',
      'PROJ-728'
    )
    const resumed = await service.currentAuthorization(
      'org-a',
      'session-b',
      'PROJ-728'
    )
    expect(a.data?.permission.authorizedActions).toEqual(['record'])
    expect(b.data?.permission.authorizedActions).toEqual(['implement'])
    expect(resumed).toEqual(b)
    expect(mocks.list).toHaveBeenNthCalledWith(
      1,
      'tenant-a',
      'native-session-a',
      'issue-a'
    )
    expect(mocks.list).toHaveBeenNthCalledWith(
      2,
      'tenant-a',
      'native-session-b',
      'issue-a'
    )
  })
  it('persists canonical assignment, native session and idempotency evidence', async () => {
    const input = {
      issueId: 'PROJ-728',
      sourceRef: 'user-message-1',
      authorizedActions: ['implement' as const],
      prohibitions: ['merge'],
      evidenceQuote: 'Implement this but do not merge.',
      source: 'user' as const,
    }
    await service.recordAuthorization('org-a', 'session-b', input)
    expect(mocks.record).toHaveBeenCalledWith(
      'tenant-a',
      'native-session-b',
      { ...input, issueId: 'issue-a' },
      'session-b'
    )
  })
  it('denies cross-project session claims before reading or writing events', async () => {
    mocks.issue.mockResolvedValue({
      data: { id: 'issue-b', projectId: 'project-b' },
      error: null,
    })
    const result = await service.currentAuthorization(
      'org-a',
      'session-a',
      'issue-b'
    )
    expect(result).toMatchObject({
      data: null,
      error: { code: 'projects/authorization-context-unavailable' },
    })
    expect(mocks.list).not.toHaveBeenCalled()
    expect(mocks.record).not.toHaveBeenCalled()
  })
})
