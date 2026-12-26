import type { Label } from '@876/projects/contracts'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/settings/labels',
  useSearchParams: () => new URLSearchParams(),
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

const LABELS = [
  label({ id: 'c', name: 'small', parentId: 'g', description: 'Under 1d' }),
  label({ id: 'g', name: 'Size', isGroup: true }),
]

describe('ProjectsLabelsTable', () => {
  it('lists a group before its children, whatever order they arrive in', () => {
    render(<ProjectsLabelsTable labels={LABELS} />)

    const rows = within(screen.getByRole('table')).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('Size')
    expect(rows[1]).toHaveTextContent('Group, 1 label')
    expect(rows[2]).toHaveTextContent('small')
  })

  it('offers the group selector for a label and none for a group', () => {
    render(<ProjectsLabelsTable canEdit labels={LABELS} />)

    expect(
      screen.getByRole('combobox', { name: 'Group for small' })
    ).toHaveValue('g')
    expect(
      screen.queryByRole('combobox', { name: 'Group for Size' })
    ).toBeNull()
  })
})
