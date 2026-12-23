/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  theme: { theme: 'system' as 'light' | 'dark' | 'system', setTheme: vi.fn() },
}))

vi.mock('@/lib/client/request', () => ({ request: mocks.request }))
vi.mock('@/components/ui/components/theme', () => ({
  useTheme: () => mocks.theme,
}))

import { AccountSheet, getInitials } from './account-sheet.js'

const user = {
  name: 'Althea Morgan',
  email: 'althea@islandcommerce.test',
  avatar: null,
}

type SheetProps = Parameters<typeof AccountSheet>[0]

/** The sheet is controlled: the phone shell and Settings hold its state. */
function Host(extraProps: Partial<SheetProps>) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open account
      </button>
      <AccountSheet
        user={user}
        userRole="owner"
        currentOrg={{ id: 'org_1', name: '876 Workspace', slug: '876' }}
        orgs={[
          { id: 'org_1', name: '876 Workspace', slug: '876' },
          { id: 'org_2', name: 'Island Ops', slug: 'island-ops' },
        ]}
        showOrgSwitcher
        notificationCount={3}
        open={open}
        onOpenChange={setOpen}
        {...extraProps}
      />
    </>
  )
}

async function openSheet(extraProps: Partial<SheetProps> = {}) {
  const actor = userEvent.setup()
  render(<Host {...extraProps} />)
  await actor.click(screen.getByRole('button', { name: 'Open account' }))
  await screen.findByRole('dialog')
  return actor
}

describe('AccountSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.theme.theme = 'system'
    mocks.request.mockResolvedValue({ data: { ok: true }, error: null })
  })

  it('shows the person, role, email, and selects System when theme follows the system', async () => {
    await openSheet()

    expect(screen.getByRole('heading', { name: 'Althea Morgan' })).toBeVisible()
    expect(screen.getByText('althea@islandcommerce.test')).toBeVisible()
    expect(screen.getByText('owner')).toBeVisible()
    expect(screen.getByRole('radio', { name: 'System' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute(
      'aria-checked',
      'false'
    )
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute(
      'aria-checked',
      'false'
    )
  })

  it('switches theme between Light, Dark, and System', async () => {
    const actor = await openSheet()
    await actor.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(mocks.theme.setTheme).toHaveBeenCalledWith('dark')

    await actor.click(screen.getByRole('radio', { name: 'Light' }))
    expect(mocks.theme.setTheme).toHaveBeenCalledWith('light')
  })

  it('uses inset grouped lists with solid destination icons and links Notifications and Install app', async () => {
    await openSheet()

    const dialog = screen.getByRole('dialog')
    expect(
      dialog.querySelector('[data-slot="grouped-list"]')
    ).toBeInTheDocument()
    expect(
      dialog.querySelectorAll('[data-slot="destination-icon"]').length
    ).toBeGreaterThanOrEqual(3)

    expect(screen.getByRole('link', { name: /Notifications/ })).toHaveAttribute(
      'href',
      '/settings/notifications'
    )
    expect(screen.getByLabelText('3 unread')).toHaveTextContent('3')
    expect(screen.getByRole('link', { name: 'Install app' })).toHaveAttribute(
      'href',
      '/install'
    )
  })

  it('expands organizations and posts to switch-org when selected', async () => {
    const actor = await openSheet()
    await actor.click(screen.getByRole('button', { name: /Organization/ }))
    await actor.click(screen.getByRole('button', { name: 'Island Ops' }))

    await waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith(
        '/api/auth/switch-org',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ organizationId: 'org_2' }),
        })
      )
    )
  })

  it('offers a hosted workspace creation link', async () => {
    await openSheet()
    expect(
      screen.getByRole('link', { name: 'Create workspace' })
    ).toHaveAttribute('href', '/workspaces/new')
  })

  it('signs out via POST /api/auth/logout and forgets stored usage', async () => {
    localStorage.setItem('876:usage-summary:org_1:usr_1', '{}')
    const actor = await openSheet()
    await actor.click(screen.getByRole('button', { name: 'Sign out' }))

    await waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith('/api/auth/logout', {
        method: 'POST',
      })
    )
    await waitFor(() =>
      expect(localStorage.getItem('876:usage-summary:org_1:usr_1')).toBeNull()
    )
  })
})

describe('getInitials', () => {
  it('takes two initials from a name, or the start of the email', () => {
    expect(getInitials('Althea Morgan', 'a@b.test')).toBe('AM')
    expect(getInitials('', 'althea@b.test')).toBe('AL')
  })
})
