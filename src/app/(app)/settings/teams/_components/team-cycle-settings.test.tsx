/** @vitest-environment jsdom */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requestMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request: requestMock }))

import { TeamCycleSettings } from './team-cycle-settings'

const initial = {
  enabled: false,
  durationWeeks: 2,
  cooldownWeeks: 0,
  startWeekday: 1,
  timezone: 'UTC',
  upcomingCount: 2,
  autoAddActiveIssues: false,
  rollover: true,
}

beforeEach(() => {
  requestMock.mockReset()
  requestMock.mockResolvedValue({ data: initial, error: null })
})

describe('TeamCycleSettings', () => {
  it('saves the edited cadence', async () => {
    render(<TeamCycleSettings teamId="team1" initial={initial} canManage />)
    await userEvent.click(screen.getByRole('switch', { name: 'Enable cycles' }))
    await userEvent.selectOptions(screen.getByLabelText('Cycle duration'), '3')
    await userEvent.selectOptions(screen.getByLabelText('Cycles start on'), '5')
    await userEvent.click(
      screen.getByRole('button', { name: 'Save cycle settings' })
    )
    const [url, init] = requestMock.mock.calls[0]
    expect(url).toBe('/api/teams/team1/cycle-settings')
    expect(JSON.parse(init.body)).toMatchObject({
      enabled: true,
      durationWeeks: 3,
      startWeekday: 5,
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
  })

  it('shows the save error', async () => {
    requestMock.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Invalid timezone' },
    })
    render(<TeamCycleSettings teamId="team1" initial={initial} canManage />)
    await userEvent.click(
      screen.getByRole('button', { name: 'Save cycle settings' })
    )
    expect(await screen.findByText('Invalid timezone')).toBeTruthy()
  })

  it('is read-only for non-owners and reports a load error', () => {
    const { unmount } = render(
      <TeamCycleSettings teamId="team1" initial={initial} canManage={false} />
    )
    expect(
      screen.queryByRole('button', { name: 'Save cycle settings' })
    ).toBeNull()
    expect(screen.getByLabelText('Cycle duration')).toBeDisabled()
    unmount()
    render(
      <TeamCycleSettings
        teamId="team1"
        initial={null}
        canManage
        loadError="Boom"
      />
    )
    expect(screen.getByText('Boom')).toBeTruthy()
  })
})
