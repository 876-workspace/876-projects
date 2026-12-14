import type { Label } from '@876/projects/contracts'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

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
    expect(table.parentElement?.className).toContain('ds-table-wrap')
  })

  it('links to label detail on desktop without adding a phone row action', () => {
    const { container } = render(<ProjectsLabelsTable labels={[label()]} />)
    expect(
      within(screen.getByRole('table')).getByRole('link', { name: 'View api' })
    ).toHaveAttribute('href', '/labels/lbl_1')
    const mobile = container.querySelector(
      '[data-slot="data-table-rows"]'
    ) as HTMLElement
    expect(
      within(mobile).queryByRole('link', { name: 'View api' })
    ).not.toBeInTheDocument()
  })

  it('renders the quiet empty state without rows in desktop and phone views', () => {
    const { container } = render(<ProjectsLabelsTable labels={[]} />)
    expect(
      within(screen.getByRole('table')).getByText('No labels yet')
    ).toBeInTheDocument()
    expect(
      within(
        container.querySelector('[data-slot="data-table-rows"]') as HTMLElement
      ).getByText('No labels yet')
    ).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /api/ })).not.toBeInTheDocument()
  })

  it('lists group children under their group in desktop and phone views', () => {
    const { container } = render(
      <ProjectsLabelsTable
        labels={[
          label({ id: 'g', name: 'Size', isGroup: true }),
          label({
            id: 'c',
            name: 'small',
            parentId: 'g',
            description: 'Under 1d',
          }),
        ]}
      />
    )
    const table = screen.getByRole('table')
    expect(within(table).getByText('small')).toBeInTheDocument()
    expect(within(table).getByText(/group, 1 labels/)).toBeInTheDocument()

    const phoneRows = container.querySelectorAll(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )
    expect(phoneRows).toHaveLength(2)
    expect(phoneRows[0]!.querySelector('.ds-mrow-lead')).toHaveTextContent(
      'Size'
    )
    expect(phoneRows[1]!.querySelector('.ds-mrow-lead')).toHaveTextContent(
      'small'
    )
    expect(phoneRows[1]!.querySelector('.ds-mrow-meta')).toHaveTextContent(
      '#6b7280'
    )
    expect(phoneRows[1]!.querySelector('.ds-mrow-meta')).toHaveTextContent(
      'Under 1d'
    )
  })

  it('keeps the group selector usable in phone trailing cells and hides group-row dashes on phone', () => {
    const { container } = render(
      <ProjectsLabelsTable
        canEdit
        labels={[
          label({ id: 'g', name: 'Size', isGroup: true }),
          label({
            id: 'c',
            name: 'small',
            parentId: 'g',
            description: 'Under 1d',
          }),
        ]}
      />
    )

    const phoneRows = container.querySelectorAll(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )
    expect(phoneRows).toHaveLength(2)

    const groupTrailing = phoneRows[0]!.querySelector(
      '.ds-mrow-trailing'
    ) as HTMLElement
    expect(within(groupTrailing).queryByRole('combobox')).toBeNull()
    expect(groupTrailing.querySelector('span')).toHaveClass('max-md:hidden')

    const childTrailing = phoneRows[1]!.querySelector(
      '.ds-mrow-trailing'
    ) as HTMLElement
    expect(
      within(childTrailing).getByRole('combobox', { name: 'Group for small' })
    ).toHaveValue('g')
  })
})
