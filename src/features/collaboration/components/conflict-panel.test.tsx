import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  ConflictPanel,
  conflictDetailsOf,
  type ConflictServerState,
} from './conflict-panel.js'

const server: ConflictServerState = {
  title: 'Server title',
  summary: null,
  body: { contentFormat: 'markdown', body: 'Server body\n' },
  currentRevisionId: 'rev_9',
}

describe('conflictDetailsOf', () => {
  it('narrows revision conflicts with id-only details', () => {
    expect(
      conflictDetailsOf({
        code: 'projects/plan-revision-conflict',
        details: { expectedRevisionId: 'rev_1', currentRevisionId: 'rev_9' },
      })
    ).toEqual({ expectedRevisionId: 'rev_1', currentRevisionId: 'rev_9' })
  })

  it('rejects other codes and malformed details', () => {
    expect(conflictDetailsOf(null)).toBeNull()
    expect(
      conflictDetailsOf({ code: 'projects/unavailable', details: {} })
    ).toBeNull()
    expect(
      conflictDetailsOf({
        code: 'projects/plan-revision-conflict',
        details: { body: 'leaked?' },
      })
    ).toBeNull()
  })
})

describe('ConflictPanel', () => {
  function setup(overrides?: Partial<Parameters<typeof ConflictPanel>[0]>) {
    const onReload = vi.fn()
    const onMerge = vi.fn()
    render(
      <ConflictPanel
        expectedRevisionId="rev_1"
        server={server}
        loading={false}
        yoursTitle="My title"
        yours={{ contentFormat: 'markdown', body: 'My body\n' }}
        pending={false}
        onReload={onReload}
        onMerge={onMerge}
        {...overrides}
      />
    )
    return { onReload, onMerge }
  }

  it('compares server and local bodies on demand', async () => {
    const user = userEvent.setup()
    setup()
    expect(screen.queryByText(/Server body/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Compare' }))
    expect(screen.getByText(/Server body/)).toBeInTheDocument()
    expect(screen.getByText(/My body/)).toBeInTheDocument()
  })

  it('disables actions while the latest revision loads', () => {
    setup({ server: null, loading: true })
    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Reload latest into the form' })
    ).toHaveAttribute('aria-busy', 'true')
    expect(
      screen.getByRole('button', {
        name: 'Keep mine and retry with the latest token',
      })
    ).toBeDisabled()
  })
})
