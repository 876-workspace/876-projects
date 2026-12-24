import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { listMock, commentsDataMock } = vi.hoisted(() => ({
  listMock: vi.fn(),
  commentsDataMock: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: { comments: { list: listMock } },
}))

vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: vi.fn(async () => ({ labels: {}, error: null })),
}))

vi.mock('@/features/projects/components/issue-comments-data', () => ({
  IssueCommentsData: (props: Record<string, unknown>) => {
    commentsDataMock(props)
    return <div>Comment thread</div>
  },
}))

import { IssueCommentsLoader } from './issue-comments-loader.js'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('IssueCommentsLoader', () => {

  it('shows the failure instead of an empty thread when the request fails', async () => {
    listMock.mockResolvedValue({
      data: null,
      error: { code: 'projects/comments-unavailable', message: 'Nope.' },
    })

    render(await IssueCommentsLoader({ orgId: 'org_1', issueRef: 'PROJ-12' }))

    expect(commentsDataMock).not.toHaveBeenCalled()
    expect(screen.getByText('Comments could not be loaded')).toBeInTheDocument()
  })
})
