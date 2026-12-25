// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserListRow } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  fetch: vi.fn(),
  writeText: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

import { useInviteActions } from './use-invite-actions.js'

const invite: UserListRow = {
  object: 'projects.user',
  id: 'inv_1',
  kind: 'invite',
  userId: null,
  firstName: null,
  lastName: null,
  email: 'pending@example.com',
  avatar: null,
  position: null,
  role: 'member',
  status: 'invited',
  access: null,
  expiresAt: 1_700_600_000,
  inviteUrl: null,
  createdAt: 1_700_000_000,
}

const answers = (data: unknown) => ({
  ok: true,
  json: async () => ({ data, error: null }),
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', mocks.fetch)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText.mockResolvedValue(undefined) },
  })
})

describe('useInviteActions', () => {
  it('makes a link for an invitation that has none, and copies it', async () => {
    const url = 'https://enterprise.876.test/invite/tok'
    mocks.fetch.mockResolvedValueOnce(answers({ email: invite.email, url }))
    const { result } = renderHook(() => useInviteActions())

    await act(() => result.current.copyLink(invite))

    expect(mocks.fetch).toHaveBeenCalledWith(
      '/api/settings/users/invites/inv_1/link',
      { method: 'POST' }
    )
    expect(mocks.writeText).toHaveBeenCalledWith(url)
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('resends and cancels through the invitation routes', async () => {
    mocks.fetch.mockResolvedValue(answers({ email: invite.email }))
    const { result } = renderHook(() => useInviteActions())

    await act(() => result.current.resend(invite))
    await act(() => result.current.cancel(invite))

    expect(mocks.fetch.mock.calls).toEqual([
      ['/api/settings/users/invites/inv_1/resend', { method: 'POST' }],
      ['/api/settings/users/invites/inv_1', { method: 'DELETE' }],
    ])
  })

  it('says why when an invitation could not be canceled', async () => {
    mocks.fetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ data: null, error: { message: 'Already used.' } }),
    })
    const { result } = renderHook(() => useInviteActions())

    await act(() => result.current.cancel(invite))

    expect(result.current.notice).toEqual({
      tone: 'negative',
      message: 'Already used.',
    })
    expect(mocks.refresh).not.toHaveBeenCalled()
  })
})
