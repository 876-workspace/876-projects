import '@testing-library/jest-dom/vitest'

import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}))

import { DataTable } from './data-table'

type Row = {
  id?: string
  name: string
  email: string
}

const columns: ColumnDef<Row, unknown>[] = [
  {
    accessorKey: 'name',
    header: 'Name',
  },
  {
    accessorKey: 'email',
    header: 'Email',
  },
]

const rows: Row[] = [
  {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
  },
]

describe('DataTable', () => {
  it('does not trigger row actions when selecting a row', async () => {
    const user = userEvent.setup()
    const onRowClick = vi.fn()
    render(
      <DataTable
        columns={columns}
        data={rows}
        enableRowSelection
        onRowClick={onRowClick}
      />
    )

    await user.click(screen.getByRole('checkbox', { name: 'Select row' }))

    expect(onRowClick).not.toHaveBeenCalled()
  })

  describe('phone rows', () => {
    type Person = {
      name: string
      company: string
      email: string
      joined: string
      status: string
    }
    const personColumns: ColumnDef<Person, unknown>[] = [
      { accessorKey: 'name', header: 'Name' },
      { accessorKey: 'company', header: 'Company' },
      { accessorKey: 'email', header: 'Email' },
      { accessorKey: 'joined', header: 'Joined' },
      { id: 'status', header: 'Status', cell: () => 'Active' },
    ]
    const person: Person = {
      name: 'Ada',
      company: '',
      email: 'ada@example.com',
      joined: 'Oct 3',
      status: 'active',
    }

    function phoneRow() {
      render(<DataTable columns={personColumns} data={[person]} />)
      return document.querySelector('[data-slot="data-table-rows"] li')!
    }

    it('joins non-empty meta values and skips empty ones', () => {
      const row = phoneRow()
      const meta = [
        ...row.querySelectorAll('.ds-mrow-meta > span:not([hidden])'),
      ].map((node) => node.textContent)

      expect(meta).toEqual(['ada@example.com', 'Oct 3'])
    })

    it('limits the meta line to two values', () => {
      render(
        <DataTable
          columns={personColumns}
          data={[{ ...person, company: 'Acme' }]}
        />
      )
      const meta = document.querySelectorAll(
        '.ds-mrow-meta > span:not([hidden])'
      )

      expect(meta).toHaveLength(2)
      expect(meta[0]).toHaveTextContent('Acme')
    })

    it('honors a column that opts out with meta.mobile', () => {
      render(
        <DataTable
          columns={[
            personColumns[0]!,
            { ...personColumns[2]!, meta: { mobile: 'hidden' } },
            personColumns[3]!,
          ]}
          data={[person]}
        />
      )
      const meta = [
        ...document.querySelectorAll('.ds-mrow-meta > span:not([hidden])'),
      ].map((node) => node.textContent)

      expect(meta).toEqual(['Oct 3'])
    })
  })

  describe('getRowHref', () => {
    beforeEach(() => {
      mocks.push.mockReset()
    })

    it('opens the row on Enter without triggering onRowClick on desktop', async () => {
      const user = userEvent.setup()
      const onRowClick = vi.fn()
      const onRowFocus = vi.fn()
      const onRowContextMenu = vi.fn()

      render(
        <DataTable
          columns={columns}
          data={rows}
          getRowHref={() => '/people/ada'}
          onRowClick={onRowClick}
          onRowFocus={onRowFocus}
          onRowContextMenu={onRowContextMenu}
          getRowProps={() => ({ 'data-custom': 'yes' })}
        />
      )

      const table = screen.getByRole('table')
      const desktopRow = within(table)
        .getByText('Ada Lovelace')
        .closest('tr') as HTMLTableRowElement
      expect(desktopRow).toHaveAttribute('data-record-row', '')
      expect(desktopRow).toHaveAttribute('data-custom', 'yes')

      desktopRow.focus()
      expect(onRowFocus).toHaveBeenCalledWith(rows[0])

      fireEvent.contextMenu(desktopRow)
      expect(onRowContextMenu).toHaveBeenCalledTimes(1)

      await user.keyboard('{Enter}')
      expect(mocks.push).toHaveBeenCalledWith('/people/ada')
      expect(onRowClick).not.toHaveBeenCalled()
    })

    it('opens a new tab on ctrl-click', () => {
      const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
      try {
        render(
          <DataTable
            columns={columns}
            data={rows}
            getRowHref={() => '/people/ada'}
          />
        )

        const table = screen.getByRole('table')
        fireEvent.click(within(table).getByText('Ada Lovelace'), {
          ctrlKey: true,
        })

        expect(openSpy).toHaveBeenCalledWith(
          '/people/ada',
          '_blank',
          'noopener,noreferrer'
        )
        expect(mocks.push).not.toHaveBeenCalled()
      } finally {
        openSpy.mockRestore()
      }
    })

    it('does not navigate when clicking a button inside a row', async () => {
      const user = userEvent.setup()
      const onAction = vi.fn()
      const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
      try {
        render(
          <DataTable
            columns={[
              ...columns,
              {
                id: 'actions',
                header: 'Actions',
                cell: () => (
                  <button type="button" onClick={onAction}>
                    Inspect
                  </button>
                ),
              },
            ]}
            data={rows}
            getRowHref={() => '/people/ada'}
          />
        )

        const table = screen.getByRole('table')
        await user.click(within(table).getByRole('button', { name: 'Inspect' }))

        expect(onAction).toHaveBeenCalledTimes(1)
        expect(mocks.push).not.toHaveBeenCalled()
        expect(openSpy).not.toHaveBeenCalled()
      } finally {
        openSpy.mockRestore()
      }
    })
  })
})

describe('DataTable as a list on a view', () => {
  const people = [
    { id: 'grace', name: 'Grace Hopper', email: 'grace@example.com' },
    { id: 'ada', name: 'Ada Lovelace', email: 'ada@example.com' },
  ]
  const controls = {
    order: ['name', 'email'],
    widths: {},
    pinned: ['name'],
    onWidthsChange: vi.fn(),
    onOrderChange: vi.fn(),
  }
  const sized: ColumnDef<Row, unknown>[] = [
    { id: 'name', accessorKey: 'name', header: 'Name', size: 200 },
    { id: 'email', accessorKey: 'email', header: 'Email', size: 100 },
  ]
  const names = () =>
    within(screen.getByRole('table'))
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[0]!.textContent)
  const rowBox = (name: RegExp) =>
    within(
      within(screen.getByRole('table')).getByRole('row', { name })
    ).getByRole('checkbox')

  it("reports a server sort and keeps the server's order", async () => {
    const onSortingChange = vi.fn()
    render(
      <DataTable
        columns={columns}
        data={people}
        sortingMode="server"
        sorting={[{ id: 'name', desc: false }]}
        onSortingChange={onSortingChange}
      />
    )
    expect(names()).toEqual(['Grace Hopper', 'Ada Lovelace'])
    await userEvent.click(screen.getByRole('columnheader', { name: 'Name' }))
    expect(onSortingChange).toHaveBeenCalledWith([{ id: 'name', desc: true }])
    expect(names()).toEqual(['Grace Hopper', 'Ada Lovelace'])
  })

  it('keeps the selection on a refetch and drops it on a new query', async () => {
    const table = (data: Row[], selectionKey: string) => (
      <DataTable
        columns={columns}
        data={data}
        bulkActions={[{ id: 'archive', label: 'Archive', onSelect: vi.fn() }]}
        selectionKey={selectionKey}
      />
    )
    const { rerender } = render(table(people, 'all'))
    await userEvent.click(rowBox(/Ada Lovelace/))
    expect(screen.getByRole('status')).toHaveTextContent('1 selected')

    rerender(table([people[1]!, people[0]!], 'all'))
    expect(rowBox(/Ada Lovelace/)).toBeChecked()
    expect(rowBox(/Grace Hopper/)).not.toBeChecked()

    rerender(table(people, 'q=ada'))
    expect(screen.queryByRole('status')).toBeNull()
    rerender(table(people, 'all'))
    expect(rowBox(/Ada Lovelace/)).not.toBeChecked()
  })

  it('asks before a destructive action, then runs it on the eligible rows', async () => {
    const onSelect = vi.fn()
    render(
      <DataTable
        columns={columns}
        data={people}
        bulkActions={[
          {
            id: 'archive',
            label: 'Archive',
            destructive: true,
            eligible: (row) => row.name.startsWith('Ada'),
            onSelect,
          },
        ]}
      />
    )
    await userEvent.click(
      within(screen.getByRole('table')).getByRole('checkbox', {
        name: 'Select all',
      })
    )
    await userEvent.click(screen.getByRole('button', { name: 'Archive' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Archive 1 selected?')
    expect(onSelect).not.toHaveBeenCalled()
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Archive' })
    )
    expect(onSelect).toHaveBeenCalledWith([people[1]], expect.any(Function))
  })

  it('keeps a pinned column beside the one before it after a resize', () => {
    const table = (widths: Record<string, number>) => (
      <DataTable
        columns={sized}
        data={people}
        enableRowSelection
        columnControls={{ ...controls, widths, pinned: ['name', 'email'] }}
      />
    )
    const { rerender } = render(table({ name: 200 }))
    const left = (name: string) =>
      screen.getByRole('columnheader', { name: new RegExp(name) }).style.left
    expect(left('Name')).toBe('36px')
    expect(left('Email')).toBe('calc(236px)')
    rerender(table({ name: 260 }))
    expect(left('Email')).toBe('calc(296px)')
  })

  it('resizes a column by drag, by key and back to its usual width', () => {
    const onWidthsChange = vi.fn()
    render(
      <DataTable
        columns={sized}
        data={people}
        columnControls={{ ...controls, widths: { name: 240 }, onWidthsChange }}
      />
    )
    const handle = screen.getByRole('separator', { name: 'Resize Name column' })
    fireEvent.pointerDown(handle, { button: 0, clientX: 100 })
    fireEvent.pointerMove(handle, { clientX: 130 })
    expect(handle).toHaveAttribute('aria-valuenow', '270')
    expect(onWidthsChange).not.toHaveBeenCalled()
    fireEvent.pointerUp(handle, { clientX: 130 })
    expect(onWidthsChange).toHaveBeenLastCalledWith({ name: 270 })
    fireEvent.keyDown(handle, { key: 'ArrowLeft' })
    expect(onWidthsChange).toHaveBeenLastCalledWith({ name: 230 })
    fireEvent.doubleClick(handle)
    expect(onWidthsChange).toHaveBeenLastCalledWith({})
  })

  it('leaves a pinned header sticky when it can also move', () => {
    render(
      <DataTable columns={sized} data={people} columnControls={controls} />
    )
    const header = (name: RegExp) => screen.getByRole('columnheader', { name })
    // `relative` would override the pinned cell's sticky position.
    expect(header(/Name/)).not.toHaveClass('relative')
    expect(header(/Email/)).toHaveClass('relative')
  })

  it('moves a column by drag, but never across the pinned edge', () => {
    const onOrderChange = vi.fn()
    const table = (pinned: string[]) => (
      <DataTable
        columns={sized}
        data={people}
        columnControls={{ ...controls, pinned, onOrderChange }}
      />
    )
    const drag = () => {
      const dataTransfer = { setData: vi.fn(), effectAllowed: '' }
      const target = screen.getByRole('columnheader', { name: /Name/ })
      fireEvent.dragStart(screen.getByRole('columnheader', { name: /Email/ }), {
        dataTransfer,
      })
      fireEvent.dragOver(target, { dataTransfer })
      fireEvent.drop(target, { dataTransfer })
    }
    const { rerender } = render(table(['name']))
    drag()
    expect(onOrderChange).not.toHaveBeenCalled()
    rerender(table([]))
    drag()
    expect(onOrderChange).toHaveBeenCalledWith(['email', 'name'])
  })

  it("shows the server's count for a group and hides its rows when collapsed", async () => {
    const onToggle = vi.fn()
    const table = (collapsedGroups: string[]) => (
      <DataTable
        columns={columns}
        data={[]}
        groups={[
          {
            key: 'started',
            fieldLabel: 'Status',
            label: 'In progress',
            count: 14,
            rows: people,
          },
        ]}
        collapsedGroups={collapsedGroups}
        onToggleGroupCollapse={onToggle}
      />
    )
    const { rerender } = render(table([]))
    const header = screen.getByRole('button', {
      name: 'Status, In progress, 14',
    })
    expect(header).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(header)
    expect(onToggle).toHaveBeenCalledWith('started')
    rerender(table(['started']))
    expect(
      within(screen.getByRole('table')).queryByText('Ada Lovelace')
    ).toBeNull()
  })

  it('leaves a link inside a row to the link', async () => {
    const onRowClick = vi.fn()
    render(
      <DataTable
        columns={[
          {
            id: 'name',
            header: 'Name',
            cell: ({ row }) => <a href="#ada">{row.original.name}</a>,
          },
          columns[1]!,
        ]}
        data={rows}
        onRowClick={onRowClick}
      />
    )
    const table = within(screen.getByRole('table'))
    await userEvent.click(table.getByRole('link'))
    expect(onRowClick).not.toHaveBeenCalled()
    await userEvent.click(table.getByText('ada@example.com'))
    expect(onRowClick).toHaveBeenCalledWith(rows[0])
  })
})
