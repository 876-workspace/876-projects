import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { FloatingGlobalAdd, GlobalAdd } from './global-add.js'

const actions = [
  { label: 'Issue', href: '/issues/new' },
  { label: 'Project', href: '/projects/new' },
]

describe('FloatingGlobalAdd', () => {
  it('exposes the create action by name', () => {
    render(<FloatingGlobalAdd actions={actions} />)

    expect(
      screen.getByRole('button', { name: 'Create new' })
    ).toBeInTheDocument()
  })

  it('derives its position from the shared floating geometry', () => {
    render(<FloatingGlobalAdd actions={actions} />)

    const trigger = screen.getByRole('button', { name: 'Create new' })

    expect(trigger.className).toContain('fixed')
    expect(trigger.className).toContain(
      'bottom-[var(--projects-mobile-fab-bottom)]'
    )
    expect(trigger.className).not.toContain('calc(')
  })

  it('opens the Issue and Project actions above the button', async () => {
    const user = userEvent.setup()
    render(<FloatingGlobalAdd actions={actions} />)

    await user.click(screen.getByRole('button', { name: 'Create new' }))

    expect(
      await screen.findByRole('menuitem', { name: 'Issue' })
    ).toHaveAttribute('href', '/issues/new')
    expect(
      await screen.findByRole('menuitem', { name: 'Project' })
    ).toHaveAttribute('href', '/projects/new')
  })

  it('renders nothing when no create destination is usable', () => {
    const { container } = render(<FloatingGlobalAdd actions={[]} />)

    expect(container).toBeEmptyDOMElement()
  })
})

describe('GlobalAdd', () => {
  it('exposes the compact create action by name', () => {
    render(<GlobalAdd actions={actions} />)

    expect(
      screen.getByRole('button', { name: 'Create new' })
    ).toBeInTheDocument()
  })

  it('renders nothing when no create destination is usable', () => {
    const { container } = render(<GlobalAdd actions={[]} />)

    expect(container).toBeEmptyDOMElement()
  })
})
