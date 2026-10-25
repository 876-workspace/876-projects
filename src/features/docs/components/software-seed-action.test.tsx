import { act, fireEvent, render, screen, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SoftwareSeedAction } from './software-seed-action.js'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  seed: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => mocks }))
vi.mock('@/lib/client', () => ({
  client: { software: { seed: mocks.seed } },
}))

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.seed.mockResolvedValue({
    data: { created: [{ id: 'entity_1' }] },
    error: null,
  })
})

describe('Docs empty-state software seed action', () => {
  it('seeds the selected structural root and refreshes the reader', async () => {
    render(<SoftwareSeedAction projectId="project_1" />)
    fireEvent.change(screen.getByLabelText('Linked repository ID (optional)'), {
      target: { value: 'repo_1' },
    })
    fireEvent.change(screen.getByLabelText('Application key'), {
      target: { value: 'app' },
    })
    fireEvent.change(screen.getByLabelText('Application name'), {
      target: { value: 'Application' },
    })
    fireEvent.change(screen.getByLabelText('Repository root path'), {
      target: { value: 'apps/web' },
    })
    fireEvent.change(screen.getByLabelText('Root name'), {
      target: { value: 'Web' },
    })

    await act(async () => {
      const button = screen.getByRole('button', { name: 'Seed software map' })
      fireEvent.submit(button.closest('form')!)
    })

    expect(mocks.seed).toHaveBeenCalledWith('project_1', {
      repositoryId: 'repo_1',
      application: { key: 'app', name: 'Application' },
      roots: [{ path: 'apps/web', rootKind: 'app', name: 'Web' }],
    })
    expect(mocks.refresh).toHaveBeenCalledOnce()
    expect(screen.getByRole('status').textContent).toMatch(/software map/)
  })
})
