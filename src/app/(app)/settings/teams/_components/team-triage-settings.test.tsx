/** @vitest-environment jsdom */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requestMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: requestMock }))

import { TeamTriageSettings } from './team-triage-settings'
import { pickRecord } from '@/test/pick-record'

const people = [
  { userId: 'u1', label: 'Ada' },
  { userId: 'u2', label: 'Bo' },
]
const initial = {
  triageEnabled: false,
  triageApiEnabled: false,
  triageOwnerUserId: null,
  triageRotationUserIds: [],
}

beforeEach(() => {
  requestMock.mockReset()
  requestMock.mockResolvedValue({ data: {}, error: null })
})

describe('TeamTriageSettings', () => {
  it('saves the toggle, owner and rotation order', async () => {
    render(
      <TeamTriageSettings
        teamId="team1"
        initial={initial}
        people={people}
        canManage
      />
    )
    await userEvent.click(screen.getByRole('switch', { name: 'Enable triage' }))
    await pickRecord(/Triage owner/, 'Ada')
    await userEvent.click(screen.getByLabelText('Bo'))
    await userEvent.click(screen.getByLabelText('Ada'))
    await userEvent.click(
      screen.getByRole('button', { name: 'Save triage settings' })
    )
    await waitFor(() => expect(requestMock).toHaveBeenCalled())
    expect(requestMock).toHaveBeenCalledWith(
      '/api/teams/team1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({
          triageEnabled: true,
          triageApiEnabled: false,
          triageOwnerUserId: 'u1',
          triageRotationUserIds: ['u2', 'u1'],
        }),
      })
    )
    expect(await screen.findByText('Saved')).toBeTruthy()
  })

  it('shows a save error and is read only for non-owners', async () => {
    requestMock.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Forbidden' },
    })
    const { unmount } = render(
      <TeamTriageSettings
        teamId="team1"
        initial={initial}
        people={people}
        canManage
      />
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Save triage settings' })
    )
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Forbidden'
    )
    unmount()
    render(
      <TeamTriageSettings
        teamId="team1"
        initial={initial}
        people={people}
        canManage={false}
      />
    )
    expect(
      screen.queryByRole('button', { name: 'Save triage settings' })
    ).toBeNull()
    expect(
      screen
        .getByRole('switch', {
          name: 'Enable triage',
        })
        .getAttribute('aria-disabled')
    ).toBe('true')
  })
})
