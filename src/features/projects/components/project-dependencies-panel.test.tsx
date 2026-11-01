import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ProjectDependenciesPanel } from './project-dependencies-panel'

describe('ProjectDependenciesPanel', () => {
  it('renders upstream dependsOn and downstream dependedOnBy with non-colour status labels', () => {
    render(
      <ProjectDependenciesPanel
        projectId="prj_alpha"
        dependsOn={[
          {
            id: 'prjdep_1',
            projectId: 'prj_alpha',
            dependsOnProjectId: 'prj_core',
            note: 'Needs auth schema',
            project: {
              id: 'prj_core',
              key: 'CORE',
              name: 'Core Platform',
              status: 'active',
              health: 'on-track',
              targetDate: null,
            },
          },
          {
            id: 'prjdep_2',
            projectId: 'prj_alpha',
            dependsOnProjectId: 'prj_design',
            note: null,
            project: {
              id: 'prj_design',
              key: 'DSG',
              name: 'Design Tokens',
              status: 'completed',
              health: 'on-track',
              targetDate: null,
            },
          },
        ]}
        dependedOnBy={[
          {
            id: 'prjdep_3',
            projectId: 'prj_mobile',
            dependsOnProjectId: 'prj_alpha',
            note: 'Waits on API v2',
            project: {
              id: 'prj_mobile',
              key: 'MOB',
              name: 'Mobile App',
              status: 'planned',
              health: 'no-signal',
              targetDate: null,
            },
          },
        ]}
      />
    )

    expect(screen.getByText('1 active blocker')).toBeInTheDocument()
    expect(screen.getByText('CORE · Core Platform')).toBeInTheDocument()
    expect(
      screen.getByText(/Status: Active \(Active blocker\)/)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Status: Completed \(Resolved prerequisite\)/)
    ).toBeInTheDocument()
    expect(screen.getByText('MOB · Mobile App')).toBeInTheDocument()
    expect(screen.getByText(/Note: Waits on API v2/)).toBeInTheDocument()
  })

  it('allows adding and removing dependencies when canEdit is true with 44px controls', async () => {
    const onAdd = vi.fn()
    const onRemove = vi.fn()

    render(
      <ProjectDependenciesPanel
        projectId="prj_alpha"
        canEdit
        dependsOn={[
          {
            id: 'prjdep_1',
            projectId: 'prj_alpha',
            dependsOnProjectId: 'prj_core',
            note: null,
            project: {
              id: 'prj_core',
              key: 'CORE',
              name: 'Core Platform',
              status: 'active',
              health: 'on-track',
              targetDate: null,
            },
          },
        ]}
        dependedOnBy={[]}
        availableProjects={[
          { id: 'prj_core', key: 'CORE', name: 'Core Platform' },
          { id: 'prj_infra', key: 'INF', name: 'Infrastructure' },
        ]}
        onAddDependency={onAdd}
        onRemoveDependency={onRemove}
      />
    )

    const select = screen.getByLabelText('Depends on project')
    expect(select.className).toContain('min-h-11')
    fireEvent.change(select, { target: { value: 'prj_infra' } })

    const noteInput = screen.getByLabelText('Dependency note')
    expect(noteInput.className).toContain('min-h-11')
    fireEvent.change(noteInput, { target: { value: 'VPC peering' } })

    const addButton = screen.getByRole('button', { name: 'Add dependency' })
    expect(addButton.className).toContain('min-h-11')
    fireEvent.click(addButton)

    await waitFor(() => {
      expect(onAdd).toHaveBeenCalledWith({
        dependsOnProjectId: 'prj_infra',
        note: 'VPC peering',
      })
    })

    const removeButton = screen.getByRole('button', {
      name: 'Remove dependency on Core Platform',
    })
    expect(removeButton.className).toContain('min-h-11')
    fireEvent.click(removeButton)

    await waitFor(() => {
      expect(onRemove).toHaveBeenCalledWith('prjdep_1')
    })
  })
})
