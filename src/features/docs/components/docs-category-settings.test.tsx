import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocsCategorySettings } from './docs-category-settings.js'

const mocks = vi.hoisted(() => ({ update: vi.fn() }))
vi.mock('@/lib/client', () => ({
  client: { docs: { updateProjectConfig: mocks.update } },
}))

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.update.mockResolvedValue({
    data: {
      object: 'projects.docs-project-config',
      archetypes: ['api-first', 'sdk'],
      categoryGroups: ['Start here', 'API reference', 'Migration'],
      updatedAt: 123,
    },
    error: null,
  })
})

describe('Docs category settings', () => {
  it('saves project-owned archetypes and previews composed unique groups', async () => {
    render(
      <DocsCategorySettings
        projectId="project_1"
        initial={{
          object: 'projects.docs-project-config',
          archetypes: ['api-first'],
          categoryGroups: ['Start here', 'Guides'],
          updatedAt: 0,
        }}
      />
    )
    expect(screen.getByText(/Start here · Guides · API reference/)).toBeTruthy()
    fireEvent.click(screen.getByLabelText('SDK'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save categories' }))
    })
    expect(mocks.update).toHaveBeenCalledWith('project_1', {
      archetypes: ['api-first', 'sdk'],
    })
    expect(screen.getByRole('status').textContent).toContain('saved')
  })
})
