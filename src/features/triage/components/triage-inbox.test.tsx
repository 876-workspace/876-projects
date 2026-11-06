/** @vitest-environment jsdom */

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requestMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: requestMock }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import { ProjectsShortcutsHost } from '@/features/projects/shortcuts/shortcuts-host'

import { TriageInbox } from './triage-inbox'

const item = (n: number) => ({
  object: 'projects.triage-item' as const,
  issueId: `iss_${n}`,
  identifier: `T-${n}`,
  title: `Item ${n}`,
  summary: null,
  priority: 'none',
  teamId: 'team1',
  projectId: null,
  source: 'integration',
  creatorUserId: null,
  assigneeUserId: null,
  enteredAt: 100 + n,
  snoozedUntil: null,
})
const props = { teamId: 'team1', teamName: 'Platform', canEdit: true, now: 200 }

beforeEach(() => {
  requestMock.mockReset()
  requestMock.mockResolvedValue({ data: {}, error: null })
})

describe('TriageInbox', () => {
  it('shows an empty state', () => {
    render(<TriageInbox {...props} initialItems={[]} />)
    expect(screen.getByText('Nothing to triage')).toBeTruthy()
  })

  it('shows a load error with a retry that reloads', async () => {
    requestMock.mockResolvedValueOnce({
      data: { items: [item(1)] },
      error: null,
    })
    render(<TriageInbox {...props} initialItems={[]} loadError="Down" />)
    expect(screen.getByRole('alert').textContent).toContain('Down')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByText('Item 1')).toBeTruthy())
    expect(requestMock).toHaveBeenCalledWith('/api/teams/team1/triage')
  })

  it('moves with J/K and accepts with 1', async () => {
    // J/K come from the shared shortcut registry, whose host owns keydown.
    render(
      <>
        <ProjectsShortcutsHost />
        <TriageInbox {...props} initialItems={[item(1), item(2)]} />
      </>
    )
    fireEvent.keyDown(window, { key: 'j' })
    expect(
      screen
        .getByRole('button', { name: /Item 2/ })
        .getAttribute('aria-current')
    ).toBe('true')
    fireEvent.keyDown(window, { key: 'k' })
    expect(
      screen
        .getByRole('button', { name: /Item 1/ })
        .getAttribute('aria-current')
    ).toBe('true')
    fireEvent.keyDown(window, { key: '1' })
    await waitFor(() => expect(screen.queryByText('Item 1')).toBeNull())
    expect(requestMock).toHaveBeenCalledWith(
      '/api/teams/team1/triage/iss_1/accept',
      expect.objectContaining({ method: 'POST', body: '{}' })
    )
    expect(screen.getByRole('status', { name: '' }).textContent).toContain(
      'T-1 accepted.'
    )
  })

  it('requires a reason to decline, then posts it', async () => {
    render(<TriageInbox {...props} initialItems={[item(1)]} />)
    fireEvent.keyDown(window, { key: '3' })
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirm decline' })
    )
    expect(screen.getByRole('alert').textContent).toContain('Enter a reason')
    expect(requestMock).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText(/Reason/), 'Out of scope')
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirm decline' })
    )
    await waitFor(() =>
      expect(requestMock).toHaveBeenCalledWith(
        '/api/teams/team1/triage/iss_1/decline',
        expect.objectContaining({
          body: JSON.stringify({ reason: 'Out of scope' }),
        })
      )
    )
  })

  it('opens duplicate with 2 and snooze with H, ignoring keys typed into fields', async () => {
    render(<TriageInbox {...props} initialItems={[item(1)]} />)
    fireEvent.keyDown(window, { key: '2' })
    const field = screen.getByLabelText(/Duplicate of/)
    await userEvent.type(field, 'T-9')
    fireEvent.keyDown(field, { key: '3' })
    expect(screen.queryByLabelText(/Reason/)).toBeNull()
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirm duplicate' })
    )
    await waitFor(() =>
      expect(requestMock).toHaveBeenCalledWith(
        '/api/teams/team1/triage/iss_1/duplicate',
        expect.objectContaining({
          body: JSON.stringify({ canonicalIssueRef: 'T-9' }),
        })
      )
    )
  })

  it('snoozes with H and keeps the item when the API fails', async () => {
    requestMock.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Nope' },
    })
    render(<TriageInbox {...props} initialItems={[item(1)]} />)
    fireEvent.keyDown(window, { key: 'h' })
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirm snooze' })
    )
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Nope')
    )
    expect(screen.getByText('Item 1')).toBeTruthy()
    expect(requestMock).toHaveBeenCalledWith(
      '/api/teams/team1/triage/iss_1/snooze',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('is read only without edit access', () => {
    render(<TriageInbox {...props} canEdit={false} initialItems={[item(1)]} />)
    expect(screen.queryByRole('button', { name: /Accept/ })).toBeNull()
    fireEvent.keyDown(window, { key: '1' })
    expect(requestMock).not.toHaveBeenCalled()
    expect(screen.getByText('Read only')).toBeTruthy()
  })
})
