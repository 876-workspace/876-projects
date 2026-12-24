// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ClientGrantList } from './client-grant-list.js'
import type { ClientGrant } from './types.js'

function makeGrant(overrides?: Partial<ClientGrant>): ClientGrant {
  return {
    object: 'projects.client-grant',
    id: 'grant_1',
    projectId: 'p_1',
    userLabel: 'Client User',
    invitedAt: Date.UTC(2026, 2, 4) / 1000,
    revokedAt: null,
    ...overrides,
  }
}

describe('ClientGrantList', () => {
  afterEach(cleanup)

  it('shows Revoked for a grant with revokedAt set including 0', () => {
    render(
      <ClientGrantList
        grants={[makeGrant({ revokedAt: 0 })]}
        revokeActionBase="/grants"
      />
    )

    expect(screen.getByText('Revoked')).toBeInTheDocument()
    expect(screen.getByText('Revoked Jan 1, 1970')).toBeInTheDocument()
    expect(screen.queryByText('Active')).not.toBeInTheDocument()
    expect(document.querySelector('form')).toBeNull()
  })

  it('offers a revoke form for an active grant', () => {
    render(
      <ClientGrantList grants={[makeGrant()]} revokeActionBase="/grants" />
    )

    expect(
      screen.getByRole('button', { name: 'Revoke' })
    ).toBeInTheDocument()
    const form = document.querySelector('form')
    expect(form).toHaveAttribute('action', '/grants/grant_1')
    expect(form).toHaveAttribute('method', 'post')
  })

  it('posts to the trimmed revokeActionBase with the encoded grant id', () => {
    render(
      <ClientGrantList
        grants={[makeGrant({ id: 'grant/1 2' })]}
        revokeActionBase="/grants/"
      />
    )

    expect(document.querySelector('form')).toHaveAttribute(
      'action',
      '/grants/grant%2F1%202'
    )
  })
})
