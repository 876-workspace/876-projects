// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  fetch: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

import type { OrgMember } from '@/types/users'
import { MemberRoleActions } from './member-role-actions.js'

const member: OrgMember = {
  object: 'organization_member',
  id: 'mem_2',
  user_id: 'usr_2',
  role: 'member',
  role_id: null,
  position: null,
  status: 'active',
  first_name: 'Grace',
  last_name: 'Hopper',
  email: 'grace@example.com',
  avatar: null,
  created_at: 1_700_000_000,
}

describe('MemberRoleActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', mocks.fetch)
  })

  it('changes a member role between admin, member, and guest', async () => {
    mocks.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: { ...member, role: 'admin' },
        error: null,
      }),
    })

    render(<MemberRoleActions member={member} isSelf={false} />)
    fireEvent.change(screen.getByLabelText('Change role for Grace Hopper'), {
      target: { value: 'admin' },
    })

    await waitFor(() =>
      expect(mocks.fetch).toHaveBeenCalledWith(
        '/api/settings/users/mem_2',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ role: 'admin' }),
        })
      )
    )
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('requires confirmation before removing a member', async () => {
    mocks.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: { object: 'organization_member', id: 'mem_2', deleted: true },
        error: null,
      }),
    })

    render(<MemberRoleActions member={member} isSelf={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(mocks.fetch).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm remove' }))
    await waitFor(() =>
      expect(mocks.fetch).toHaveBeenCalledWith('/api/settings/users/mem_2', {
        method: 'DELETE',
      })
    )
  })

  it('disables role changes and removal for the current user', () => {
    render(<MemberRoleActions member={member} isSelf={true} />)
    expect(
      screen.getByLabelText('Change role for Grace Hopper')
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled()
  })
})
