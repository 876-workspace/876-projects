// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  AccessState,
  EmptyState,
  ErrorState,
  NoResultsState,
  OfflineState,
} from './list-states'

afterEach(cleanup)

describe('list states', () => {
  it('announces the empty state politely, with its one action', () => {
    render(
      <EmptyState
        title="No users yet"
        description="Add one."
        action={{ label: 'Add user', href: '/users/new' }}
      />
    )
    const state = screen.getByRole('status')
    expect(state).toHaveTextContent('No users yet')
    expect(state).toHaveTextContent('Add one.')
    expect(screen.getByRole('link', { name: 'Add user' })).toHaveAttribute(
      'href',
      '/users/new'
    )
  })

  it('offers Clear filters when nothing matches', async () => {
    const onClear = vi.fn()
    render(<NoResultsState onClear={onClear} />)
    expect(screen.getByRole('status')).toHaveTextContent('No matches')
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('reports a failure as an alert with Try again', async () => {
    const onRetry = vi.fn()
    render(<ErrorState message="Core is down." onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Core is down.')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('names the section and offers nothing that would fail without access', () => {
    render(<AccessState section="Users" />)
    expect(screen.getByRole('status')).toHaveTextContent(
      "You don't have access to Users"
    )
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('says the device is offline, with Try again', () => {
    render(<OfflineState onRetry={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent("You're offline")
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
  })

  it('does not move focus to a state', () => {
    const before = document.activeElement
    render(<ErrorState onRetry={() => {}} />)
    expect(document.activeElement).toBe(before)
  })
})
