/** @vitest-environment jsdom */

import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ request: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))

import { TeamSettingsManager } from './team-settings-manager'

const team = {
  id: 'team/1',
  name: 'Engineering',
  description: 'Builds things',
  key: 'ENG',
  slug: 'engineering',
  status: 'active',
} as const

afterEach(cleanup)
beforeEach(() => vi.resetAllMocks())

describe('Team settings', () => {
  it('saves only changed metadata and keeps the issue key and slug', async () => {
    const user = userEvent.setup()
    const renamed = { ...team, name: 'Platform' }
    mocks.request.mockResolvedValue({ data: renamed, error: null })
    render(<TeamSettingsManager team={team} />)
    const save = screen.getByRole('button', { name: 'Save Team settings' })
    expect(save).toBeDisabled()
    await user.clear(screen.getByLabelText('Name'))
    await user.type(screen.getByLabelText('Name'), 'Platform')
    await user.click(save)
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/teams/team%2F1',
      expect.objectContaining({
        method: 'PATCH',
        body: '{"name":"Platform"}',
      })
    )
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Team settings saved'
    )
    expect(screen.getByText(/Issue key: ENG/)).toHaveTextContent(
      'URL slug: engineering'
    )
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })

  it('does not retire on cancel; sends one confirmed retirement and allows restore', async () => {
    const user = userEvent.setup()
    mocks.request
      .mockResolvedValueOnce({
        data: { ...team, status: 'retired' },
        error: null,
      })
      .mockResolvedValueOnce({ data: team, error: null })
    render(<TeamSettingsManager team={team} />)
    await user.click(screen.getByRole('button', { name: 'Retire Team' }))
    const modal = screen.getByRole('alertdialog', { name: 'Retire Team?' })
    await user.click(within(modal).getByRole('button', { name: 'Cancel' }))
    expect(mocks.request).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Retire Team' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Retire Team',
      })
    )
    expect(mocks.request).toHaveBeenNthCalledWith(
      1,
      '/api/teams/team%2F1/lifecycle',
      expect.objectContaining({
        method: 'POST',
        body: '{"status":"retired"}',
      })
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Team retired')
    expect(
      screen.queryByRole('form', { name: 'Edit Team settings' })
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Restore Team' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Restore Team',
      })
    )
    expect(mocks.request).toHaveBeenNthCalledWith(
      2,
      '/api/teams/team%2F1/lifecycle',
      expect.objectContaining({
        method: 'POST',
        body: '{"status":"active"}',
      })
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Team restored')
  })

  it('keeps the confirmation open on a refusal and does not refresh', async () => {
    const user = userEvent.setup()
    mocks.request.mockResolvedValue({
      data: null,
      error: { message: 'Permission changed. The Team was not retired.' },
    })
    render(<TeamSettingsManager team={team} />)
    await user.click(screen.getByRole('button', { name: 'Retire Team' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Retire Team',
      })
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Permission changed'
    )
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(mocks.refresh).not.toHaveBeenCalled()
  })
})
