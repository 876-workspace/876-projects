import type { Label } from '@876/projects/contracts'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ProjectsLabelsTable } from './labels-table.js'

function label(overrides: Partial<Label> = {}): Label {
  return {
    object: 'projects.label',
    id: 'lbl_1',
    tenantId: 'tnt_1',
    name: 'api',
    color: '#6b7280',
    description: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

describe('ProjectsLabelsTable', () => {
  it('confines the table to an independent horizontal scroll region', () => {
    render(<ProjectsLabelsTable labels={[label()]} />)
    const table = screen.getByRole('table')
    expect(table.parentElement?.className).toContain(
      'projects-table-card-content'
    )
  })

  it('renders the quiet empty state without rows', () => {
    render(<ProjectsLabelsTable labels={[]} />)
    expect(screen.getByText('No labels yet')).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /api/ })).not.toBeInTheDocument()
  })

  it('lists group children under their group', () => {
    render(
      <ProjectsLabelsTable
        labels={[
          label({ id: 'g', name: 'Size', isGroup: true }),
          label({ id: 'c', name: 'small', parentId: 'g' }),
        ]}
      />
    )
    expect(screen.getByText('small')).toBeInTheDocument()
    expect(screen.getByText(/group, 1 labels/)).toBeInTheDocument()
  })
})
