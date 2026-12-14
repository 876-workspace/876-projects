// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), request: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))

import { IssueFavoriteButton } from './issue-favorite-button.js'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Issue favorite controls', () => {
  it('supports keyboard activation in the detail header and requests refresh of the sidebar', async () => {
    const user = userEvent.setup()
    mocks.request.mockResolvedValue({ data: { favorite: true }, error: null })
    render(<IssueFavoriteButton issueId="iss_a" favorite={false} />)
    const button = screen.getByRole('button', { name: 'Add to Favorites' })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    await user.tab()
    expect(button).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/issue-favorites',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ issueId: 'iss_a', favorite: true }),
      })
    )
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })

  it('names the sidebar item and keeps it visible with a recoverable error when removal fails', async () => {
    const user = userEvent.setup()
    mocks.request.mockResolvedValueOnce({
      data: null,
      error: { message: 'Try again.' },
    })
    render(
      <IssueFavoriteButton
        issueId="iss_a"
        issueTitle="My Issue"
        favorite
        sidebar
      />
    )
    const button = screen.getByRole('button', {
      name: 'Remove My Issue from Favorites',
    })
    await user.click(button)
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/issue-favorites',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ issueId: 'iss_a', favorite: false }),
      })
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again.')
    await waitFor(() => expect(button).not.toBeDisabled())
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(mocks.refresh).not.toHaveBeenCalled()
  })
})
