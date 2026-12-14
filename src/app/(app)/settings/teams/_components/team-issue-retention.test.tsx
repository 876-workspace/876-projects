import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/lib/client/request', () => mocks)

import { TeamIssueRetention } from './team-issue-retention.js'

beforeEach(() => mocks.request.mockReset())
describe('Team Issue retention controls', () => {
  it('requires the owner to preview the current choice before enabling it', async () => {
    mocks.request
      .mockResolvedValueOnce({ data: { days: null } })
      .mockResolvedValueOnce({
        data: { days: 90, eligible: 3, checkedAt: 100 },
      })
      .mockResolvedValueOnce({ data: { days: 90 } })
    render(<TeamIssueRetention teamId="team_1" />)
    const preview = await screen.findByRole('button', {
      name: 'Preview eligible Issues',
    })
    expect(
      screen.queryByRole('button', { name: 'Enable automatic archiving' })
    ).not.toBeInTheDocument()
    fireEvent.click(preview)
    expect(await screen.findByText(/3 Issues are eligible/)).toBeVisible()
    fireEvent.click(
      screen.getByRole('button', { name: 'Enable automatic archiving' })
    )
    expect(await screen.findByText('Retention policy saved.')).toBeVisible()
    const [route, init] = mocks.request.mock.calls[2]!
    expect(route).toBe('/api/teams/team_1/issue-retention')
    expect(JSON.parse(init.body)).toEqual({
      days: 90,
      expectedDays: null,
      previewCount: 3,
    })
  })
  it('invalidates the preview when the window changes', async () => {
    mocks.request
      .mockResolvedValueOnce({ data: { days: null } })
      .mockResolvedValueOnce({
        data: { days: 90, eligible: 0, checkedAt: 100 },
      })
    render(<TeamIssueRetention teamId="team_1" />)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Preview eligible Issues' })
    )
    await screen.findByRole('button', { name: 'Enable automatic archiving' })
    fireEvent.change(screen.getByLabelText('Retention days'), {
      target: { value: '120' },
    })
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Enable automatic archiving' })
      ).toBeNull()
    )
    expect(mocks.request).toHaveBeenCalledTimes(2)
  })
})
