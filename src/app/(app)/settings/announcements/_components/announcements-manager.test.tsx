/** @vitest-environment jsdom */

import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkspaceAnnouncement } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({ request: vi.fn(), refresh: vi.fn() }))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

import { AnnouncementsManager } from './announcements-manager'

const now = 1787767200
const row: WorkspaceAnnouncement = {
  object: 'projects.workspace-announcement',
  id: 'wsann_1',
  title: null,
  message: 'Maintenance tonight',
  tone: 'warning',
  dismissible: true,
  startsAt: now,
  endsAt: null,
  withdrawnAt: null,
  createdAt: now,
}

afterEach(cleanup)
beforeEach(() => vi.resetAllMocks())

describe('Workspace announcement settings', () => {
  it('submits only announcement content and schedule, never an organization ID', async () => {
    const user = userEvent.setup()
    mocks.request.mockResolvedValue({ data: row, error: null })
    render(<AnnouncementsManager initial={[]} checkedAt={now} />)
    await user.type(screen.getByLabelText('Message'), row.message)
    await user.selectOptions(screen.getByLabelText('Tone'), 'warning')
    await user.click(
      screen.getByRole('button', { name: 'Publish or schedule' })
    )
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/workspace-announcements',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          message: row.message,
          tone: 'warning',
          dismissible: true,
        }),
      })
    )
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Announcement published.'
    )
    expect(screen.getByText(row.message)).toBeInTheDocument()
  })

  it('does not withdraw until confirmed and preserves history', async () => {
    const user = userEvent.setup()
    mocks.request.mockResolvedValue({
      data: { ...row, withdrawnAt: now },
      error: null,
    })
    render(<AnnouncementsManager initial={[row]} checkedAt={now} />)
    await user.click(screen.getByRole('button', { name: 'Withdraw' }))
    expect(mocks.request).not.toHaveBeenCalled()
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Withdraw announcement',
      })
    )
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/workspace-announcements',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ id: row.id }),
      })
    )
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Announcement withdrawn.'
    )
    expect(screen.getByText(row.message)).toBeInTheDocument()
  })
})
