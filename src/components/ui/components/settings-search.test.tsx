import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { SettingsSearch, type SettingsSearchEntry } from './settings-search.js'

const entries: SettingsSearchEntry[] = [
  {
    label: 'Preferences',
    href: '/settings/preferences',
    section: 'Workspace',
    keywords: ['payment terms', 'late fees'],
  },
  {
    label: 'Numbering',
    href: '/settings/numbering',
    section: 'Sales',
    keywords: ['prefix', 'sequence'],
  },
  {
    label: 'Hide zero-value lines',
    href: '/settings/modules/invoices',
    section: 'Invoices',
    keywords: ['omit', 'zero-amount'],
  },
]

function searchbox(): HTMLElement {
  return screen.getByRole('searchbox', { name: 'Search settings' })
}

describe('SettingsSearch', () => {
  it('renders only the input before any query', () => {
    render(<SettingsSearch entries={entries} />)

    expect(searchbox()).toBeVisible()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByText('No settings found')).not.toBeInTheDocument()
  })

  it('matches on the item label', async () => {
    const user = userEvent.setup()
    render(<SettingsSearch entries={entries} />)

    await user.type(searchbox(), 'number')

    expect(
      screen.getByRole('link', { name: 'NumberingSales' })
    ).toHaveAttribute('href', '/settings/numbering')
    expect(
      screen.queryByRole('link', { name: 'PreferencesWorkspace' })
    ).not.toBeInTheDocument()
  })

  it('matches on the section name', async () => {
    const user = userEvent.setup()
    render(<SettingsSearch entries={entries} />)

    await user.type(searchbox(), 'workspace')

    expect(
      screen.getByRole('link', { name: 'PreferencesWorkspace' })
    ).toBeVisible()
  })

  it('matches on keywords', async () => {
    const user = userEvent.setup()
    render(<SettingsSearch entries={entries} />)

    await user.type(searchbox(), 'late fees')

    expect(
      screen.getByRole('link', { name: 'PreferencesWorkspace' })
    ).toBeVisible()
  })

  it('matches case-insensitively', async () => {
    const user = userEvent.setup()
    render(<SettingsSearch entries={entries} />)

    await user.type(searchbox(), 'PREFIX')

    expect(screen.getByRole('link', { name: 'NumberingSales' })).toBeVisible()
  })

  it('matches catalog preference entries by hint words', async () => {
    const user = userEvent.setup()
    render(<SettingsSearch entries={entries} />)

    await user.type(searchbox(), 'zero-amount')

    expect(
      screen.getByRole('link', { name: 'Hide zero-value linesInvoices' })
    ).toBeVisible()
  })

  it('shows the empty state when nothing matches', async () => {
    const user = userEvent.setup()
    render(<SettingsSearch entries={entries} />)

    await user.type(searchbox(), 'no-such-setting')

    expect(screen.getByText('No settings found')).toBeVisible()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('focuses the input when slash is pressed outside a field', async () => {
    const user = userEvent.setup()
    render(<SettingsSearch entries={entries} />)

    expect(searchbox()).not.toHaveFocus()
    await user.keyboard('/')

    expect(searchbox()).toHaveFocus()
  })

  it('ignores slash while focus is already in an input', async () => {
    const user = userEvent.setup()
    render(
      <div>
        <input aria-label="Other field" />
        <SettingsSearch entries={entries} />
      </div>
    )

    const other = screen.getByRole('textbox', { name: 'Other field' })
    other.focus()
    await user.keyboard('/')

    expect(searchbox()).not.toHaveFocus()
    expect(other).toHaveValue('/')
  })

  it('opens the first result on Enter', async () => {
    const user = userEvent.setup()
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    try {
      render(<SettingsSearch entries={entries} />)

      await user.type(searchbox(), 'num')
      await user.keyboard('{Enter}')

      expect(click).toHaveBeenCalledTimes(1)
    } finally {
      click.mockRestore()
    }
  })

  it('clears the query and results on Escape', async () => {
    const user = userEvent.setup()
    render(<SettingsSearch entries={entries} />)

    await user.type(searchbox(), 'number')
    expect(screen.getByRole('link', { name: 'NumberingSales' })).toBeVisible()

    await user.keyboard('{Escape}')

    expect(searchbox()).toHaveValue('')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('exposes an accessible label', () => {
    render(<SettingsSearch entries={entries} />)

    expect(searchbox()).toHaveAttribute('placeholder', 'Search settings')
  })
})
