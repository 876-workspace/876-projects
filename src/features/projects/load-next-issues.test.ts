import { beforeEach, describe, expect, it, vi } from 'vitest'

const nextIssues = vi.hoisted(() => vi.fn())
vi.mock('@/lib/clients/projects', () => ({
  projects: { suggestions: { nextIssues } },
}))

import { loadNextIssues } from './load-next-issues.js'

const query = { scope: 'user', id: 'user_1' } as const

describe('loadNextIssues', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the suggestions and cycles', async () => {
    nextIssues.mockResolvedValue({
      data: { data: [], cycles: [['A-1']] },
      error: null,
    })

    expect(await loadNextIssues('org_1', query)).toEqual({
      status: 'ok',
      suggestions: [],
      cycles: [['A-1']],
    })
    expect(nextIssues).toHaveBeenCalledWith('org_1', query)
  })

  it('turns a refusal into unavailable and a failure into an error', async () => {
    nextIssues.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/forbidden', message: 'No' },
    })
    expect((await loadNextIssues('org_1', query)).status).toBe('unavailable')

    nextIssues.mockRejectedValueOnce(new Error('offline'))
    expect((await loadNextIssues('org_1', query)).status).toBe('error')
  })
})
