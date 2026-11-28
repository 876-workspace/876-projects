import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  request: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/request', () => ({
  request: mocks.request,
}))

import { ProjectVisibilityManager } from './project-visibility-manager.js'

describe('ProjectVisibilityManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.request.mockResolvedValue({
      data: { id: 'prj_1', visibility: 'private' },
      error: null,
    })
  })

  it('explains the effect of making a project private before saving, and saves only after confirmation', async () => {
    render(
      <ProjectVisibilityManager
        projectId="prj_1"
        visibility="organization"
        peopleCount={3}
        teamsCount={2}
        canEdit={true}
      />
    )

    const toggle = screen.getByRole('switch', { name: 'Private project' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')

    // Toggling shows effect explanation BEFORE calling the API.
    fireEvent.click(toggle)
    expect(mocks.request).not.toHaveBeenCalled()
    expect(
      screen.getByText('Before you save: making this project private')
    ).toBeInTheDocument()
    expect(screen.getByText(/3 people listed below/)).toBeInTheDocument()
    expect(screen.getByText(/2 linked teams/)).toBeInTheDocument()
    expect(screen.getByText(/agents they launch/)).toBeInTheDocument()

    // Cancel reverts without saving.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(mocks.request).not.toHaveBeenCalled()
    expect(toggle).toHaveAttribute('aria-checked', 'false')

    // Toggling again and clicking Save persists via PATCH /api/projects/:id.
    fireEvent.click(toggle)
    fireEvent.click(
      screen.getByRole('button', { name: 'Save private setting' })
    )
    await waitFor(() => {
      expect(mocks.request).toHaveBeenCalledWith('/api/projects/prj_1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ visibility: 'private' }),
      })
    })
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('disables the switch when the caller cannot edit', () => {
    render(
      <ProjectVisibilityManager
        projectId="prj_1"
        visibility="private"
        peopleCount={1}
        teamsCount={0}
        canEdit={false}
      />
    )

    const toggle = screen.getByRole('switch', { name: 'Private project' })
    expect(toggle).toBeDisabled()
    expect(toggle).toHaveAttribute('aria-checked', 'true')
  })
})
