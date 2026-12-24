import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { LegacyColumn } from '@tanstack/react-table/legacy'
import { describe, expect, it, vi } from 'vitest'

import { DataTableColumnHeader } from './data-table-column-header'

type Row = { name: string }

describe('DataTableColumnHeader', () => {

  it('toggles sorting from the header button without reaching the row', async () => {
    const toggle = vi.fn()
    const column = {
      getCanSort: () => true,
      getIsSorted: () => false,
      getToggleSortingHandler: () => toggle,
    } as unknown as LegacyColumn<Row, string>
    const onRowClick = vi.fn()
    render(
      <div onClick={onRowClick}>
        <DataTableColumnHeader column={column} title="Name" />
      </div>
    )

    await userEvent.setup().click(screen.getByRole('button', { name: 'Name' }))

    expect(toggle).toHaveBeenCalledTimes(1)
    expect(onRowClick).not.toHaveBeenCalled()
  })
})
