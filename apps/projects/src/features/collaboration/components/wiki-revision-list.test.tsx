import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  restore: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/collaboration', () => ({
  wikiClient: { restore: mocks.restore },
}))
import type { UiWikiRevision } from '@/types/collaboration'

import { WikiRevisionList } from './wiki-revision-list'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.restore.mockResolvedValue({ data: { id: 'wiki_1' }, error: null })
})

function revisions(): UiWikiRevision[] {
  return [
    {
      object: 'projects.wiki-revision',
      id: 'rev_2',
      pageId: 'wiki_1',
      revision: 2,
      authorLabel: 'Ada',
      bodyMarkdown: '# Title\n\nNew body\n',
      contentFormat: 'markdown',
      createdAt: 1700000100,
    },
    {
      object: 'projects.wiki-revision',
      id: 'rev_1',
      pageId: 'wiki_1',
      revision: 1,
      authorLabel: 'Unknown',
      bodyMarkdown: '# Title\n\nOld body\n',
      contentFormat: 'markdown',
      createdAt: 1700000000,
    },
  ]
}

function setup(overrides?: Partial<Parameters<typeof WikiRevisionList>[0]>) {
  return render(
    <WikiRevisionList
      projectId="prj_1"
      pageRef="wiki_1"
      pageTitle="Kickoff"
      revisions={revisions()}
      currentRevisionId="rev_2"
      {...overrides}
    />
  )
}

describe('WikiRevisionList', () => {
  it('shows author, date, and exact revision identity', () => {
    setup()
    expect(screen.getByText(/Ada/)).toBeInTheDocument()
    expect(screen.getByText('rev_2')).toBeInTheDocument()
    expect(screen.getByText('rev_1')).toBeInTheDocument()
  })

  it('expands a comparison with the previous revision', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(
      screen.getByRole('button', { name: 'Compare with revision 1' })
    )
    expect(screen.getByText(/Old body/)).toBeInTheDocument()
    expect(screen.getByText(/New body/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hide changes' }))
    expect(screen.queryByText(/Old body/)).toBeNull()
  })

  it('shows full content for the oldest revision', async () => {
    const user = userEvent.setup()
    setup()
    const buttons = screen.getAllByRole('button', { name: 'Show content' })
    expect(buttons).toHaveLength(1)
    await user.click(buttons[0]!)
    expect(screen.getByText(/Old body/)).toBeInTheDocument()
  })

  it('restores with the current revision token and refreshes', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Restore revision 1' }))
    await waitFor(() =>
      expect(mocks.restore).toHaveBeenCalledWith('prj_1', 'wiki_1', {
        revisionId: 'rev_1',
        expectedRevisionId: 'rev_2',
      })
    )
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('disables restore without a token', () => {
    setup({ currentRevisionId: null })
    expect(
      screen.getByRole('button', { name: 'Restore revision 1' })
    ).toBeDisabled()
  })

  it('keeps failed restores visible without refreshing', async () => {
    mocks.restore.mockResolvedValue({
      data: null,
      error: { code: 'projects/wiki-revision-conflict', message: 'Stale.' },
    })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Restore revision 1' }))
    await screen.findByText('Stale.')
    expect(mocks.refresh).not.toHaveBeenCalled()
  })
})
