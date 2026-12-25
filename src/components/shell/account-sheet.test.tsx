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

import { AccountSheet } from './account-sheet.js'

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
