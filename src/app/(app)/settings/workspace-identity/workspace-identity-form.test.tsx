/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceIdentityForm } from './workspace-identity-form.js'

const mock = vi.hoisted(() => ({ request: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mock.refresh }),
}))
vi.mock('@/lib/client/request', () => ({ request: mock.request }))
afterEach(cleanup)
beforeEach(() => vi.resetAllMocks())

function submit() {
  fireEvent.click(
    screen.getByRole('button', { name: 'Save workspace identity' })
  )
}

describe('Workspace identity settings', () => {
  it('shows the organization fallback and refreshes the shell after saving normalized settings', async () => {
    mock.request.mockResolvedValue({
      data: {
        identity: { name: 'Studio', icon: 'star', urlKey: 'new-studio' },
      },
      error: null,
    })
    render(<WorkspaceIdentityForm initial={null} defaultName="Efesto" />)
    expect(
      (screen.getByLabelText('Workspace name') as HTMLInputElement).value
    ).toBe('Efesto')
    fireEvent.change(screen.getByLabelText('Workspace name'), {
      target: { value: 'Studio' },
    })
    fireEvent.change(screen.getByLabelText('Workspace icon'), {
      target: { value: 'star' },
    })
    fireEvent.change(screen.getByLabelText('Workspace URL key'), {
      target: { value: 'New-Studio' },
    })
    submit()
    expect(await screen.findByText('Workspace identity saved.')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: '/w/new-studio' }).getAttribute('href')
    ).toBe('/w/new-studio')
    expect(JSON.parse(mock.request.mock.calls[0][1].body)).toEqual({
      name: 'Studio',
      icon: 'star',
      urlKey: 'new-studio',
    })
    expect(mock.refresh).toHaveBeenCalledOnce()
  })
  it('does not replace a saved link when the new URL key conflicts', async () => {
    mock.request.mockResolvedValue({
      data: null,
      error: { message: 'This workspace URL key is not available.' },
    })
    render(
      <WorkspaceIdentityForm
        initial={{ name: 'Studio', icon: 'star', urlKey: 'current' }}
        defaultName="Efesto"
      />
    )
    fireEvent.change(screen.getByLabelText('Workspace URL key'), {
      target: { value: 'other-studio' },
    })
    submit()
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('link', { name: '/w/current' })).toBeTruthy()
    expect(mock.refresh).not.toHaveBeenCalled()
  })
})
