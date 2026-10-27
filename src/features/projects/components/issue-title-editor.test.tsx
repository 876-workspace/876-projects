/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Issue } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ update: vi.fn(), refresh: vi.fn() }))
vi.mock('@/lib/client', () => ({ issuesClient: { update: mocks.update } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/components/ui/components/sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))

const { IssueTitleEditor } = await import('./issue-title-editor.js')

describe('IssueTitleEditor', () => {
  beforeEach(() => vi.clearAllMocks())

  it('preserves the draft when a stale update refreshes the server title', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-revision-conflict' },
    })
    const issue = { identifier: 'PROJ-1', title: 'Original title' } as Issue
    const { rerender } = render(<IssueTitleEditor issue={issue} revision={1} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit title' }))
    const input = screen.getByRole('textbox', { name: 'Issue title' })
    fireEvent.change(input, { target: { value: 'My draft' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
    rerender(
      <IssueTitleEditor
        issue={{ ...issue, title: 'Updated elsewhere' }}
        revision={2}
      />
    )
    expect(screen.getByRole('textbox', { name: 'Issue title' })).toHaveValue(
      'My draft'
    )
  })
})
