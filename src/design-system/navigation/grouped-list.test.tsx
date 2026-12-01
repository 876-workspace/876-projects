import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { GroupedList, GroupedListRow, GroupedListSection } from './grouped-list'

afterEach(cleanup)

describe('GroupedList', () => {
  it('renders a labelled group with its footer and rows in order', () => {
    render(
      <GroupedList>
        <GroupedListSection label="Console" footer="Who can sign in.">
          <GroupedListRow title="Roles" href="/settings/users/roles" />
          <GroupedListRow title="Credentials" value="2 expiring" />
        </GroupedListSection>
      </GroupedList>
    )

    expect(screen.getByRole('heading', { name: 'Console' })).toBeVisible()
    expect(screen.getByText('Who can sign in.')).toBeVisible()
    const items = screen.getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Roles',
      'Credentials2 expiring',
    ])
  })

  it('links a row with href and shows a chevron only for drill-in rows', () => {
    const { container } = render(
      <GroupedListSection>
        <GroupedListRow title="Roles" href="/roles" description="Grants" />
        <GroupedListRow title="Plain" />
      </GroupedListSection>
    )

    expect(screen.getByRole('link', { name: /Roles/ })).toHaveAttribute(
      'href',
      '/roles'
    )
    expect(screen.getByText('Grants')).toBeVisible()
    const rows = container.querySelectorAll('li')
    expect(rows[0]!.querySelector('svg')).not.toBeNull()
    expect(rows[1]!.querySelector('svg')).toBeNull()
  })

  it('runs onClick for a button row and not when disabled', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    const { rerender } = render(
      <GroupedListSection>
        <GroupedListRow title="Refresh" onClick={onClick} />
      </GroupedListSection>
    )
    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(onClick).toHaveBeenCalledTimes(1)

    rerender(
      <GroupedListSection>
        <GroupedListRow title="Refresh" onClick={onClick} disabled />
      </GroupedListSection>
    )
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled()
  })

  it('centres a destructive row alone, with no icon, value or chevron', () => {
    render(
      <GroupedListSection>
        <GroupedListRow
          title="Sign out"
          destructive
          icon={<span data-testid="icon" />}
          value="ignored"
          onClick={() => {}}
        />
      </GroupedListSection>
    )

    const row = screen.getByRole('button', { name: 'Sign out' })
    expect(row.closest('li')).toHaveAttribute('data-destructive', 'true')
    expect(screen.queryByTestId('icon')).toBeNull()
    expect(screen.queryByText('ignored')).toBeNull()
    expect(row.querySelector('svg')).toBeNull()
  })

  it('shows a count badge only when it is above zero, and inline controls', () => {
    render(
      <GroupedListSection>
        <GroupedListRow title="Access requests" badge={3} href="/a" />
        <GroupedListRow title="Notifications" badge={0} href="/n" />
        <GroupedListRow
          title="Email"
          control={<input type="checkbox" aria-label="Email alerts" />}
        />
      </GroupedListSection>
    )

    expect(screen.getByLabelText('3 waiting')).toHaveTextContent('3')
    expect(screen.queryByLabelText('0 waiting')).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Email alerts' })).toBeVisible()
  })

  it('marks the current row', () => {
    render(
      <GroupedListSection>
        <GroupedListRow title="Home" href="/" current />
      </GroupedListSection>
    )
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })
})
