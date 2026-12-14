import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { makeInitiative } from './fixtures'
import { InitiativeLifecycleActions } from './initiative-lifecycle-actions'

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => mocks }))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))

const path = '/api/initiatives/ini_1'

describe('Initiative lifecycle actions', () => {
  it('requires archive confirmation and supports restoring the same record', async () => {
    const initiative = makeInitiative()
    mocks.request.mockResolvedValueOnce({
      data: { ...initiative, archivedAt: 123, revision: 4 },
      error: null,
    })
    mocks.request.mockResolvedValueOnce({
      data: { ...initiative, archivedAt: null, revision: 5 },
      error: null,
    })
    render(<InitiativeLifecycleActions initiative={initiative} />)
    fireEvent.click(screen.getByRole('button', { name: 'Archive Initiative' }))
    let dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent(
      'Its linked Projects and child Initiatives will remain.'
    )
    expect(mocks.request).not.toHaveBeenCalled()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Archive Initiative' })
    )
    expect(
      await screen.findByRole('button', { name: 'Restore Initiative' })
    ).toBeInTheDocument()
    expect(mocks.request).toHaveBeenNthCalledWith(1, path, {
      method: 'PATCH',
      body: '{"archived":true,"expectedRevision":3}',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Restore Initiative' }))
    dialog = await screen.findByRole('alertdialog')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Restore Initiative' })
    )
    await screen.findByRole('button', { name: 'Archive Initiative' })
    expect(mocks.request).toHaveBeenNthCalledWith(2, path, {
      method: 'PATCH',
      body: '{"archived":false,"expectedRevision":4}',
    })
  })

  it('warns that delete may be permanent and never calls it before confirmation', async () => {
    const initiative = makeInitiative()
    mocks.request.mockResolvedValueOnce({
      data: { object: 'projects.initiative', id: initiative.id, deleted: true },
      error: null,
    })
    render(<InitiativeLifecycleActions initiative={initiative} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Initiative' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('may permanently remove the Initiative')
    expect(mocks.request).not.toHaveBeenCalled()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Delete Initiative' })
    )
    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledWith('/initiatives')
    )
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith(path, {
      method: 'DELETE',
    })
  })

  it('keeps the confirmation open and explains archive conflicts without retrying', async () => {
    mocks.request.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/initiative-revision-conflict',
        message: 'Stale',
      },
    })
    render(<InitiativeLifecycleActions initiative={makeInitiative()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Archive Initiative' }))
    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Archive Initiative' })
    )
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'This Initiative changed.'
    )
    expect(mocks.request).toHaveBeenCalledTimes(1)
    expect(mocks.replace).not.toHaveBeenCalled()
  })
})
