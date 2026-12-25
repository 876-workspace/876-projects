// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NOTIFICATION_KINDS } from '@876/projects'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }))
vi.mock('@/lib/client/collaboration', () => ({
  notificationPreferencesClient: { get: mocks.get, update: mocks.update },
}))

import {
  NOTIFICATION_KIND_LABELS,
  NotificationPreferences,
} from './notification-preferences.js'

const prefs = (disabled: string[] = []) => ({
  data: {
    kinds: NOTIFICATION_KINDS.map((kind) => ({
      kind,
      enabled: !disabled.includes(kind),
    })),
  },
  error: null,
})

describe('NotificationPreferences', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.update.mockReset()
  })
  afterEach(cleanup)

  it('renders one labelled switch per kind', async () => {
    mocks.get.mockResolvedValue(prefs(['automation']))
    render(<NotificationPreferences />)
    expect(
      screen.getByRole('status', { name: 'Loading notification preferences' })
    ).toBeInTheDocument()
    const switches = await screen.findAllByRole('switch')
    expect(switches).toHaveLength(NOTIFICATION_KINDS.length)
    for (const kind of NOTIFICATION_KINDS)
      expect(
        screen.getByRole('switch', {
          name: NOTIFICATION_KIND_LABELS[kind].name,
        })
      ).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Automation' })).toHaveAttribute(
      'aria-checked',
      'false'
    )
    expect(screen.getByRole('switch', { name: 'Mentions' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
  })

  it('saves a change with PUT semantics', async () => {
    mocks.get.mockResolvedValue(prefs())
    mocks.update.mockResolvedValue(prefs(['mention']))
    render(<NotificationPreferences />)
    await userEvent.click(
      await screen.findByRole('switch', { name: 'Mentions' })
    )
    expect(mocks.update).toHaveBeenCalledWith({ mention: false })
    expect(await screen.findByText('Mentions saved.')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Mentions' })).toHaveAttribute(
      'aria-checked',
      'false'
    )
  })

  it('rolls back when saving fails', async () => {
    mocks.get.mockResolvedValue(prefs())
    mocks.update.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Could not save.' },
    })
    render(<NotificationPreferences />)
    await userEvent.click(
      await screen.findByRole('switch', { name: 'Mentions' })
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not save.'
    )
    expect(screen.getByRole('switch', { name: 'Mentions' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
  })

  it('offers a retry when loading fails', async () => {
    mocks.get
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'x', message: 'Down.' },
      })
      .mockResolvedValueOnce(prefs())
    render(<NotificationPreferences />)
    expect(await screen.findByText('Down.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findAllByRole('switch')).toHaveLength(
      NOTIFICATION_KINDS.length
    )
  })
})
