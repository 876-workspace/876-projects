import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/lib/client/request', () => mocks)

import { TeamIssueAutoClose } from './team-issue-auto-close.js'

const settings = {
  policy: null,
  revision: 0,
  states: [
    { id: 'todo', name: 'To do', closed: false },
    { id: 'working', name: 'In progress', closed: false },
    { id: 'abandoned', name: 'Canceled', closed: true },
  ],
}
const preview = {
  eligible: 2,
  checkedAt: 200,
  sample: [{ identifier: 'ISS-1' }],
}

beforeEach(() => mocks.request.mockReset())
describe('Team stale Issue closure controls', () => {
  it('is off until open statuses, a terminal destination and a matching preview are reviewed', async () => {
    mocks.request
      .mockResolvedValueOnce({ data: settings })
      .mockResolvedValueOnce({ data: preview })
      .mockResolvedValueOnce({
        data: {
          policy: {
            days: 90,
            eligibleStateIds: ['todo'],
            destinationStateId: 'abandoned',
          },
          revision: 1,
        },
      })
    render(<TeamIssueAutoClose teamId="team_1" />)
    expect(await screen.findByText('Automatic closure is off.')).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Preview stale Issues' })
    ).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'To do' }))
    fireEvent.change(screen.getByLabelText('Closed destination'), {
      target: { value: 'abandoned' },
    })
    expect(
      screen.queryByRole('button', { name: 'Enable automatic closure' })
    ).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: 'Preview stale Issues' })
    )
    expect(await screen.findByText('Examples: ISS-1')).toBeVisible()
    fireEvent.click(
      screen.getByRole('button', { name: 'Enable automatic closure' })
    )
    expect(
      await screen.findByText('Automatic closure policy saved.')
    ).toBeVisible()
    expect(JSON.parse(mocks.request.mock.calls[2]![1].body)).toEqual({
      expectedRevision: 0,
      previewCount: 2,
      policy: {
        days: 90,
        eligibleStateIds: ['todo'],
        destinationStateId: 'abandoned',
      },
    })
  })

  it('invalidates preview when a qualifying status is edited', async () => {
    mocks.request
      .mockResolvedValueOnce({ data: settings })
      .mockResolvedValueOnce({ data: preview })
    render(<TeamIssueAutoClose teamId="team_1" />)
    fireEvent.click(await screen.findByRole('checkbox', { name: 'To do' }))
    fireEvent.change(screen.getByLabelText('Closed destination'), {
      target: { value: 'abandoned' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Preview stale Issues' })
    )
    await screen.findByRole('button', { name: 'Enable automatic closure' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'In progress' }))
    expect(
      screen.queryByRole('button', { name: 'Enable automatic closure' })
    ).toBeNull()
  })
})
