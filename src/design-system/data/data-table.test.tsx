import '@testing-library/jest-dom/vitest'

import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ save: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}))
vi.mock('@/lib/client/view-preferences', () => ({
  updateViewPreference: mocks.save,
}))

import { DataTable } from './data-table'
import { densityFromPreference } from './table-density'

type Row = {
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
  it('renders pagination after the card rather than inside its surface', () => {
    const { container } = render(
      <DataTable
        card
        columns={columns}
        data={rows}
        pagination={<span>Showing 1 record</span>}
      />
    )
    const card = container.querySelector('[data-slot="data-table-card"]')!
    const pagination = container.querySelector(
      '[data-slot="data-table-pagination"]'
    )!
    expect(card).not.toContainElement(pagination as HTMLElement)
    expect(card.nextElementSibling).toBe(pagination)
    expect(pagination).toHaveTextContent('Showing 1 record')
  })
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

    it('leads with the first column and trails with status', () => {
      const row = phoneRow()

      expect(row.querySelector('.ds-mrow-lead')).toHaveTextContent('Ada')
      expect(row.querySelector('.ds-mrow-trailing')).toHaveTextContent('Active')
    })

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

describe('DataTable density', () => {
  it('is comfortable by default and compact when asked', () => {
    const { container, rerender } = render(
      <DataTable columns={columns} data={rows} />
    )
    expect(container.querySelector('table')).toHaveAttribute(
      'data-density',
      'comfortable'
    )
    rerender(<DataTable columns={columns} data={rows} density="compact" />)
    expect(container.querySelector('table')).toHaveAttribute(
      'data-density',
      'compact'
    )
    expect(screen.queryByRole('group', { name: 'Row density' })).toBeNull()
  })

  it('stores the chosen density for the list', async () => {
    mocks.save.mockResolvedValue({
      defaultViewRef: 'system:compact',
      favoriteViewRefs: [],
    })
    const { container } = render(
      <DataTable
        card
        title="Users"
        columns={columns}
        data={rows}
        densityPreference={{ list: 'users' }}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Compact' }))
    expect(mocks.save).toHaveBeenCalledWith(
      'users.density',
      'set-default',
      'system:compact'
    )
    expect(container.querySelector('table')).toHaveAttribute(
      'data-density',
      'compact'
    )
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('reads compact only from the compact default view', () => {
    expect(densityFromPreference(undefined)).toBe('comfortable')
    expect(
      densityFromPreference({ defaultViewRef: null, favoriteViewRefs: [] })
    ).toBe('comfortable')
    expect(
      densityFromPreference({
        defaultViewRef: 'system:compact',
        favoriteViewRefs: [],
      })
    ).toBe('compact')
  })
})
