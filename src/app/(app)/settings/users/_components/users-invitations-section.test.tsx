// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  fetch: vi.fn(),
  writeText: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

import { UsersInvitationsSection } from './users-invitations-section.js'

const initialInvite = {
  object: 'invite_token' as const,
  id: 'inv_1',
  organization_id: 'org_1',
  email: 'pending@example.com',
  role: 'member',
  token: null,
  url: null,
  status: 'pending',
  expires_at: 1_700_600_000,
  source_app_id: 'app_projects',
  created_at: 1_700_000_000,
}

describe('UsersInvitationsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', mocks.fetch)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: mocks.writeText.mockResolvedValue(undefined) },
    })
  })

  it('invites a person with email, role, and selected projects and displays the invite link', async () => {
    mocks.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: {
          ...initialInvite,
          id: 'inv_new',
          email: 'ada@example.com',
          role: 'guest',
          url: 'https://enterprise.876.test/invite/tok_ada',
          pendingProjectIds: ['prj_secret'],
        },
        error: null,
      }),
    })

    render(
      <UsersInvitationsSection
        initialInvites={[]}
        projects={[
          {
            id: 'prj_secret',
            key: 'SEC',
            name: 'Secret Launch',
            visibility: 'private',
          },
        ]}
      />
    )

    fireEvent.change(screen.getByPlaceholderText('name@company.com'), {
      target: { value: 'ada@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Invite role'), {
      target: { value: 'guest' },
    })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Invite' }))

    await waitFor(() =>
      expect(
        screen.getByText('https://enterprise.876.test/invite/tok_ada')
      ).toBeInTheDocument()
    )
    expect(mocks.fetch).toHaveBeenCalledWith(
      '/api/settings/users/invites',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'ada@example.com',
          role: 'guest',
          projectIds: ['prj_secret'],
        }),
      })
    )
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
  })

  it('supports copy link, resend, and cancel on pending invitations', async () => {
    mocks.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            object: 'invite_link',
            invite_id: 'inv_1',
            email: 'pending@example.com',
            url: 'https://enterprise.876.test/invite/tok_copied',
            expires_at: 1_700_600_000,
          },
          error: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            ...initialInvite,
            id: 'inv_resent',
            url: 'https://enterprise.876.test/invite/tok_resent',
          },
          error: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { ...initialInvite, id: 'inv_resent', status: 'revoked' },
          error: null,
        }),
      })

    render(
      <UsersInvitationsSection initialInvites={[initialInvite]} projects={[]} />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    await waitFor(() =>
      expect(mocks.writeText).toHaveBeenCalledWith(
        'https://enterprise.876.test/invite/tok_copied'
      )
    )

    fireEvent.click(screen.getByRole('button', { name: 'Resend' }))
    await waitFor(() =>
      expect(
        screen.getByText('https://enterprise.876.test/invite/tok_resent')
      ).toBeInTheDocument()
    )

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.getByText('No pending invitations')).toBeInTheDocument()
    )
  })
})
