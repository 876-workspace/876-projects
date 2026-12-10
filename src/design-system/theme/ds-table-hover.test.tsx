// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DataTable } from '@/components/ui/components/data-table'
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from '@/components/ui/components/table'

// DataTable mounts the view-preference hook, which reads the App Router
// even when the test is not configuring persisted density.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

afterEach(cleanup)

type Item = { name: string }

const columns: ColumnDef<Item, unknown>[] = [
  { accessorKey: 'name', header: 'Name' },
]

describe('.ds-table interactive row markers', () => {
  it('marks DataTable body rows with data-record-row only when onRowClick is given', () => {
    const { container, rerender } = render(
      <DataTable columns={columns} data={[{ name: 'Alpha' }]} />
    )
    const staticRow = container.querySelector('tbody tr')
    expect(staticRow).not.toBeNull()
    expect(staticRow).not.toHaveAttribute('data-record-row')

    rerender(
      <DataTable
        columns={columns}
        data={[{ name: 'Alpha' }]}
        onRowClick={vi.fn()}
      />
    )
    const clickableRow = container.querySelector('tbody tr')
    expect(clickableRow).toHaveAttribute('data-record-row', 'true')
    expect(container.querySelector('thead tr')).not.toHaveAttribute(
      'data-record-row'
    )
  })

  it('marks TableRow with data-record-row when onClick is given', () => {
    const { container } = render(
      <Table>
        <TableBody>
          <TableRow>
            <TableCell>Static</TableCell>
          </TableRow>
          <TableRow onClick={vi.fn()}>
            <TableCell>Clickable</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    )
    const rows = container.querySelectorAll('tbody tr')
    expect(rows[0]).not.toHaveAttribute('data-record-row')
    expect(rows[1]).toHaveAttribute('data-record-row', 'true')
  })
})
