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

import { ProjectCollaboratorsManager } from './project-collaborators-manager.js'

describe('ProjectCollaboratorsManager (People)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.request.mockResolvedValue({ data: { ok: true }, error: null })
  })

  it('adds, updates role (Lead / Member / Viewer), and removes people on the unified roster', async () => {
    render(
      <ProjectCollaboratorsManager
        projectId="prj_1"
        collaborators={[
          { id: 'pm_1', membershipId: 'mem_lead', role: 'lead' },
          { id: 'pm_2', membershipId: 'mem_ed', role: 'editor' },
        ]}
        members={[
          { id: 'mem_lead', name: 'Ada Lovelace', email: 'ada@example.com' },
          { id: 'mem_ed', name: 'Grace Hopper', email: 'grace@example.com' },
          { id: 'mem_new', name: 'Linus Torvalds', email: 'linus@example.com' },
        ]}
        canEdit={true}
      />
    )

    // Change Grace from Member (editor) to Viewer.
    fireEvent.change(screen.getByLabelText('Role for Grace Hopper'), {
      target: { value: 'viewer' },
    })
    await waitFor(() => {
      expect(mocks.request).toHaveBeenCalledWith(
        '/api/projects/prj_1/collaborators/mem_ed',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ role: 'viewer' }),
        })
      )
    })

    // Remove Grace.
    const removeButtons = screen.getAllByRole('button', { name: 'Remove' })
    expect(removeButtons[0]).toBeDisabled() // Sole lead cannot be removed.
    expect(removeButtons[1]).not.toBeDisabled()
    fireEvent.click(removeButtons[1]!)
    await waitFor(() => {
      expect(mocks.request).toHaveBeenCalledWith(
        '/api/projects/prj_1/collaborators/mem_ed',
        expect.objectContaining({ method: 'DELETE' })
      )
    })

    // Add Linus as Viewer.
    fireEvent.change(screen.getByLabelText(/Add a person/i), {
      target: { value: 'mem_new' },
    })
    fireEvent.change(screen.getByLabelText(/^Role$/i), {
      target: { value: 'viewer' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add person' }))
    await waitFor(() => {
      expect(mocks.request).toHaveBeenCalledWith(
        '/api/projects/prj_1/collaborators',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ membershipId: 'mem_new', role: 'viewer' }),
        })
      )
    })
  })
})
