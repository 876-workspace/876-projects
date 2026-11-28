import { render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  recordDocsPageRead: vi.fn(),
}))

vi.mock('@/lib/client/daily-review', () => ({
  dailyReviewClient: {
    recordDocsPageRead: mocks.recordDocsPageRead,
  },
}))

import { DocsPageReadTracker } from './docs-page-read-tracker'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.recordDocsPageRead.mockResolvedValue({ data: { count: 1 }, error: null })
})

describe('DocsPageReadTracker', () => {
  it('records one daily read on mount and does not double-fire for the same page', async () => {
    const { rerender } = render(
      <DocsPageReadTracker projectId="prj_1" pageId="page_1" />
    )
    await waitFor(() =>
      expect(mocks.recordDocsPageRead).toHaveBeenCalledWith('prj_1', 'page_1')
    )
    rerender(<DocsPageReadTracker projectId="prj_1" pageId="page_1" />)
    expect(mocks.recordDocsPageRead).toHaveBeenCalledTimes(1)

    rerender(<DocsPageReadTracker projectId="prj_1" pageId="page_2" />)
    await waitFor(() =>
      expect(mocks.recordDocsPageRead).toHaveBeenCalledWith('prj_1', 'page_2')
    )
    expect(mocks.recordDocsPageRead).toHaveBeenCalledTimes(2)
  })
})
