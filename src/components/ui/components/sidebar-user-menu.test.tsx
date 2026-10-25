import '@testing-library/jest-dom/vitest'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { CompactUserMenu } from './sidebar-user-menu.js'

const user = {
  name: 'Alejandra Reyes',
  email: 'alejandra@example.com',
  avatar: null,
}

describe('CompactUserMenu', () => {
  it('links to the 876 Account Center on the given origin', async () => {
    const actor = userEvent.setup()
    render(
      <CompactUserMenu
        user={user}
        onSignOut={vi.fn()}
        accountOrigin="https://876-app.vercel.app/"
      />
    )

    await actor.click(screen.getByRole('button', { name: 'Open account menu' }))

    expect(
      screen.getByRole('link', { name: 'Manage your 876 Account' })
    ).toHaveAttribute('href', 'https://876-app.vercel.app/app')
  })

  it('omits the account link when no origin is configured', async () => {
    const actor = userEvent.setup()
    render(<CompactUserMenu user={user} onSignOut={vi.fn()} />)

    await actor.click(screen.getByRole('button', { name: 'Open account menu' }))

    expect(screen.getByText('alejandra@example.com')).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Manage your 876 Account' })
    ).not.toBeInTheDocument()
  })
})
