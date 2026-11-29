import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'

import type { TimeEntry } from '@876/projects/shared/time/index'

import { timeEntryTableSkeletonColumns } from './time-entry-table-skeleton-columns.js'
import { TimeEntryTable } from './time-entry-table.js'
import type { TimeEntryRow } from './shared.js'

function row(overrides: Partial<TimeEntryRow> = {}): TimeEntryRow {
  const base: TimeEntry = {
    object: 'time-entry',
    id: 'te_1',
    organizationId: 'org_1',
    workerId: 'w_1',
    workDate: '2026-09-14',
    startedAt: null,
    endedAt: null,
    durationMinutes: 150,
    source: 'manual',
    note: null,
    contextService: null,
    contextResource: null,
    contextId: null,
    parentContextResource: null,
    parentContextId: null,
    approvalStatus: 'draft',
    timesheetId: null,
    createdBy: 'u_1',
    createdAt: 1,
    updatedAt: 1,
  }
  return {
    ...base,
    ...overrides,
    contextLabel: overrides.contextLabel ?? 'Acme website',
    workerLabel: overrides.workerLabel ?? 'Ada',
  }
}

function tableProps() {
  return {
    detailBaseHref: '/time/entries',
    onEdit: vi.fn(),
    onClone: vi.fn(),
    onHistory: vi.fn(),
    onDelete: vi.fn(),
  }
}

describe('TimeEntryTable', () => {
  it('renders rows with duration and approval badge', () => {
    render(<TimeEntryTable {...tableProps()} entries={[row()]} />)

    expect(screen.getByText('Acme website')).toBeInTheDocument()
    expect(screen.getByText('2:30')).toBeInTheDocument()
    expect(screen.getByText('draft')).toBeInTheDocument()
  })

  it('links each row under the host detail href', () => {
    render(<TimeEntryTable {...tableProps()} entries={[row()]} />)

    expect(screen.getByRole('link', { name: 'Acme website' })).toHaveAttribute(
      'href',
      '/time/entries/te_1'
    )
  })

  it('offers the column menu with zero rows', async () => {
    const user = userEvent.setup()
    render(<TimeEntryTable {...tableProps()} entries={[]} />)

    expect(screen.getByText('No time entries')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Columns' }))

    expect(await screen.findByText('Duration')).toBeInTheDocument()
    expect(await screen.findByText('Worker')).toBeInTheDocument()
  })

  it('hides a column when unchecked', async () => {
    const user = userEvent.setup()
    render(<TimeEntryTable {...tableProps()} entries={[row()]} />)

    await user.click(screen.getByRole('button', { name: 'Columns' }))
    await user.click(
      await screen.findByRole('menuitemcheckbox', { name: 'Worker' })
    )

    expect(screen.queryByText('Ada')).toBeNull()
    expect(screen.getByText('Acme website')).toBeInTheDocument()
  })

  it('edits and deletes through the row menu', async () => {
    const user = userEvent.setup()
    const props = tableProps()
    render(<TimeEntryTable {...props} entries={[row()]} />)

    await user.click(
      screen.getByRole('button', { name: 'Actions for Acme website' })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    expect(props.onEdit).toHaveBeenCalledWith('te_1')

    await user.click(
      screen.getByRole('button', { name: 'Actions for Acme website' })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect(props.onDelete).toHaveBeenCalledWith('te_1')
  })

  it('hides edit and delete on locked rows', async () => {
    const user = userEvent.setup()
    render(
      <TimeEntryTable
        {...tableProps()}
        entries={[row({ locked: true, approvalStatus: 'approved' })]}
      />
    )

    expect(screen.getByText('Locked')).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Actions for Acme website' })
    )
    await screen.findByRole('menu')

    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull()
    expect(
      await screen.findByRole('menuitem', { name: 'History' })
    ).toBeInTheDocument()
  })

  it('respects host action gates', async () => {
    const user = userEvent.setup()
    render(
      <TimeEntryTable
        {...tableProps()}
        actions={{ edit: false, clone: false, history: true, remove: false }}
        entries={[row()]}
      />
    )

    await user.click(
      screen.getByRole('button', { name: 'Actions for Acme website' })
    )
    const menu = await screen.findByRole('menu')
    expect(within(menu).queryByText('Edit')).toBeNull()
    expect(within(menu).getByText('History')).toBeInTheDocument()
  })

  it('groups rows with subtotals', () => {
    render(
      <TimeEntryTable
        {...tableProps()}
        groupBy="date"
        entries={[
          row(),
          row({ id: 'te_2', durationMinutes: 30 }),
          row({ id: 'te_3', workDate: '2026-09-15' }),
        ]}
      />
    )

    expect(screen.getByText('2026-09-14 · 3:00')).toBeInTheDocument()
    expect(screen.getByText('2026-09-15 · 2:30')).toBeInTheDocument()
  })

  it('renders host extra columns', () => {
    render(
      <TimeEntryTable
        {...tableProps()}
        entries={[row()]}
        extraColumns={[
          {
            key: 'amount',
            header: 'Amount',
            cell: () => '1,200.00',
          },
        ]}
      />
    )

    expect(screen.getByText('Amount')).toBeInTheDocument()
    expect(screen.getByText('1,200.00')).toBeInTheDocument()
  })
})

describe('timeEntryTableSkeletonColumns', () => {
  it('mirrors the loaded table headers', () => {
    const labels = timeEntryTableSkeletonColumns.map((column) => column.label)

    expect(labels).toEqual([
      'Date',
      'Context',
      'Time',
      'Duration',
      'Worker',
      'Status',
      'Actions',
    ])
  })
})
