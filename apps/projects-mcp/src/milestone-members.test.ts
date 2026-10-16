import { beforeEach, describe, expect, it, vi } from 'vitest'

import { collectMilestoneMembers } from './milestone-members'
import { createClient, mockIssue } from './handlers.test-fixtures'

describe('collectMilestoneMembers', () => {
  const { client } = createClient()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  it('walks member pages to completion', async () => {
    const list = vi
      .spyOn(client.issues, 'list')
      .mockImplementation(async (_org, query) => ({
        data: {
          object: 'list' as const,
          data:
            query?.startingAfter === undefined
              ? [{ ...mockIssue, id: 'iss_1', identifier: 'CONSOLE-1' }]
              : [{ ...mockIssue, id: 'iss_2', identifier: 'CONSOLE-2' }],
          has_more: query?.startingAfter === undefined,
          total_count: 2,
          url: '/issues',
        },
        error: null,
      }))

    const result = await collectMilestoneMembers(
      client,
      'org_test_123',
      'ms_v1'
    )

    expect(result.error).toBeNull()
    expect(result.data?.issues.map((issue) => issue.identifier)).toEqual([
      'CONSOLE-1',
      'CONSOLE-2',
    ])
    expect(result.data?.stoppedBy).toBe('exhausted')
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.next).toBeNull()
    expect(list).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ milestoneId: 'ms_v1', order: 'created' })
    )
  })

  it('resumes the member walk after an explicit cursor', async () => {
    const list = vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: {
        object: 'list' as const,
        data: [{ ...mockIssue, id: 'iss_2', identifier: 'CONSOLE-2' }],
        has_more: false,
        total_count: 2,
        url: '/issues',
      },
      error: null,
    })

    const result = await collectMilestoneMembers(
      client,
      'org_test_123',
      'ms_v1',
      { startingAfter: 'iss_1' }
    )

    expect(result.error).toBeNull()
    expect(result.data?.issues.map((issue) => issue.id)).toEqual(['iss_2'])
    expect(result.data?.startedAfter).toBe('iss_1')
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.next).toBeNull()
    expect(list).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ startingAfter: 'iss_1' })
    )
  })

  it('passes list errors through without partial data', async () => {
    vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: null,
      error: { code: 'projects/milestone-not-found', message: 'missing' },
    })

    const result = await collectMilestoneMembers(
      client,
      'org_test_123',
      'ms_missing'
    )

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/milestone-not-found',
      message: 'missing',
    })
  })
})
