/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./request.js', () => ({ request: vi.fn() }))

import { request } from './request.js'
import { planFeedbackClient } from './plan-feedback.js'

const mockRequest = vi.mocked(request)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('plan feedback browser client', () => {
  it('creates feedback', async () => {
    await planFeedbackClient.create('prj_1', 'plan_1', {
      revisionId: 'wrv_1',
      blockId: 'blk_1',
      kind: 'comment',
      payload: { contentFormat: 'markdown', body: 'A comment' },
    })
    expect(mockRequest).toHaveBeenCalledWith(
      '/api/projects/prj_1/plans/plan_1/feedback',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          revisionId: 'wrv_1',
          blockId: 'blk_1',
          kind: 'comment',
          payload: { contentFormat: 'markdown', body: 'A comment' },
        }),
      })
    )
  })

  it('lists feedback with optional revision query', async () => {
    await planFeedbackClient.list('prj_1', 'plan_1', { revisionId: 'wrv_1' })
    expect(mockRequest).toHaveBeenCalledWith(
      '/api/projects/prj_1/plans/plan_1/feedback?revisionId=wrv_1',
      expect.objectContaining({})
    )

    await planFeedbackClient.list('prj_1', 'plan_1')
    expect(mockRequest).toHaveBeenCalledWith(
      '/api/projects/prj_1/plans/plan_1/feedback',
      expect.objectContaining({})
    )
  })

  it('resolves feedback', async () => {
    await planFeedbackClient.resolve('prj_1', 'plan_1', 'fb_1', {
      revisionId: 'wrv_2',
    })
    expect(mockRequest).toHaveBeenCalledWith(
      '/api/projects/prj_1/plans/plan_1/feedback/fb_1/resolve',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ revisionId: 'wrv_2' }),
      })
    )
  })
})
