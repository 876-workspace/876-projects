/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  MoreNavigation,
  splitMoreGroups,
  type MoreGroup,
} from './more-navigation'

afterEach(cleanup)

const entry = (key: string, title: string, current = false) => ({
  key,
  title,
  href: `/${key}`,
  icon: null,
  current,
})

const GROUPS: MoreGroup[] = [
  {
    key: 'operations',
    label: 'Operations',
    entries: [
      entry('communications', 'Communications'),
      entry('audit-log', 'Audit log'),
    ],
  },
  {
    key: 'platform',
    label: 'Platform',
    entries: [
      entry('apps', 'Apps', true),
      entry('settings', 'Settings'),
      entry('help', 'Help'),
    ],
  },
]

describe('splitMoreGroups', () => {
  it('moves Settings and Help under the divider and keeps the group order', () => {
    const { primary, secondary } = splitMoreGroups(GROUPS)
    expect(
      primary.map((group) => group.entries.map((item) => item.key))
    ).toEqual([['communications', 'audit-log'], ['apps']])
    expect(secondary.map((item) => item.key)).toEqual(['settings', 'help'])
  })
})

describe('MoreNavigation', () => {
  it('shows the account header, the large rows, a divider and the small rows', async () => {
    const onAccount = vi.fn()
    const onNavigate = vi.fn()
    render(
      <MoreNavigation
        groups={GROUPS}
        account={{
          name: 'Althea Morgan',
          email: 'althea@example.test',
          avatar: null,
          initials: 'AM',
        }}
        onAccount={onAccount}
        onNavigate={onNavigate}
      />
    )
    const nav = screen.getByRole('navigation', { name: 'More destinations' })
    expect(within(nav).getByText('Althea Morgan')).toBeInTheDocument()
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('data-size')])
    ).toEqual([
      ['Communications', null],
      ['Audit log', null],
      ['Apps', null],
      ['Settings', 'secondary'],
      ['Help', 'secondary'],
    ])
    expect(nav.querySelector('hr')).not.toBeNull()
    expect(within(nav).getByRole('link', { name: 'Apps' })).toHaveAttribute(
      'aria-current',
      'page'
    )

    const user = userEvent.setup()
    await user.click(within(nav).getByRole('button', { name: 'Open account' }))
    expect(onAccount).toHaveBeenCalledTimes(1)
  })

  it('leaves the account header out without an account', () => {
    render(<MoreNavigation groups={GROUPS} />)
    expect(document.querySelector('[data-slot="more-account"]')).toBeNull()
  })
})
