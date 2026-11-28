/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  GroupedList,
  GroupedListRow,
  GroupedListSection,
} from './grouped-list.js'
import { DestinationTile } from './nav-icons.js'

describe('GroupedList', () => {
  it('renders sections with labels, solid destination icons, values, badges, and chevrons', () => {
    const { container } = render(
      <GroupedList>
        <GroupedListSection label="Workspace" footer="Applies to everyone.">
          <GroupedListRow
            icon={<DestinationTile destination="teams" />}
            title="Teams"
            value="4"
            href="/settings/teams"
            current
          />
          <GroupedListRow
            icon={<DestinationTile destination="notifications" />}
            title="Notifications"
            badge={3}
            href="/settings/notifications"
          />
          <GroupedListRow
            icon={<DestinationTile destination="priorities" />}
            title="Priorities"
            value="Planned"
            disabled
            chevron={false}
          />
        </GroupedListSection>
      </GroupedList>
    )

    expect(
      screen.getByRole('heading', { level: 2, name: 'Workspace' })
    ).toBeInTheDocument()
    expect(screen.getByText('Applies to everyone.')).toBeInTheDocument()

    const teams = screen.getByRole('link', { name: /Teams/ })
    expect(teams).toHaveAttribute('href', '/settings/teams')
    expect(teams).toHaveAttribute('aria-current', 'page')
    expect(screen.getByLabelText('3 waiting')).toHaveTextContent('3')

    const rowsWithIcons = container.querySelectorAll('li[data-has-icon="true"]')
    expect(rowsWithIcons).toHaveLength(3)
    expect(
      container.querySelectorAll('[data-slot="destination-icon"]')
    ).toHaveLength(3)
  })

  it('renders a standalone destructive action centred and clickable', async () => {
    const user = userEvent.setup()
    const onSignOut = vi.fn()
    const { container } = render(
      <GroupedList>
        <GroupedListSection>
          <GroupedListRow title="Sign out" destructive onClick={onSignOut} />
        </GroupedListSection>
      </GroupedList>
    )

    const row = container.querySelector('li[data-destructive="true"]')
    expect(row).toBeInTheDocument()
    expect(row).not.toHaveAttribute('data-has-icon')

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })
})
