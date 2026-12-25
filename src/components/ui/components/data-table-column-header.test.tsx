import { render, screen } from '@testing-library/react'
import type { LegacyColumn } from '@tanstack/react-table/legacy'
import { describe, expect, it, vi } from 'vitest'

import { DataTableColumnHeader } from './data-table-column-header.js'

type Row = { name: string }

function createColumn(
  overrides: Partial<Record<'canSort' | 'sorted', unknown>> = {}
) {
  const { canSort = true, sorted = false } = overrides
  return {
    getCanSort: () => canSort,
    getIsSorted: () => sorted,
    getToggleSortingHandler: () => vi.fn(),
  } as unknown as LegacyColumn<Row, string>
}

describe('DataTableColumnHeader', () => {
  it('renders a plain label with no button when the column cannot sort', () => {
    render(
      <DataTableColumnHeader
        column={createColumn({ canSort: false })}
        title="Name"
      />
    )

    expect(screen.getByText('Name')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
