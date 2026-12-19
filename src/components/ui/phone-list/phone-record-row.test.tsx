import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PhoneRecordRow } from './phone-record-row'
import type { PhoneRowDefinition } from './types'

type Row = {
  id: string
  name: string
  total: string
  number: string
  status: string
  due: string | null
}

const definition: PhoneRowDefinition<Row> = {
  key: (row) => row.id,
  href: (row) => `/invoices/${row.id}`,
  label: (row) => `View invoice ${row.number}`,
  primary: (row) => row.name,
  amount: (row) => row.total,
  secondary: (row) => [row.number, row.status, null, ''],
  meta: (row) => (row.due ? `Due ${row.due}` : null),
}

const row: Row = {
  id: 'inv_1',
  name: 'Acme Ltd',
  total: '$1,250.00',
  number: 'INV-000091',
  status: 'Overdue 12 days',
  due: '1 Dec',
}

afterEach(() => vi.useRealTimers())

describe('PhoneRecordRow', () => {
  it('lays out primary, amount, secondary and meta on two lines', () => {
    const { container } = render(
      <PhoneRecordRow row={row} definition={definition} />
    )
    const link = screen.getByRole('link', { name: 'View invoice INV-000091' })
    expect(link.getAttribute('href')).toBe('/invoices/inv_1')
    const part = (slot: string) =>
      container.querySelector(`[data-slot="phone-record-row-${slot}"]`)
        ?.textContent
    expect(part('primary')).toBe('Acme Ltd')
    expect(part('amount')).toBe('$1,250.00')
    expect(part('secondary')).toBe('INV-000091 · Overdue 12 days')
    expect(part('meta')).toBe('Due 1 Dec')
  })

  it('leaves out an amount and meta the row does not have', () => {
    const { container } = render(
      <PhoneRecordRow
        row={{ ...row, due: null }}
        definition={{ ...definition, amount: undefined }}
      />
    )
    expect(
      container.querySelector('[data-slot="phone-record-row-amount"]')
    ).toBeNull()
    expect(
      container.querySelector('[data-slot="phone-record-row-meta"]')
    ).toBeNull()
  })

  it('opens the actions on a 500ms long press and from the context-menu key', () => {
    vi.useFakeTimers()
    const onOpenActions = vi.fn()
    render(
      <PhoneRecordRow
        row={row}
        definition={definition}
        onOpenActions={onOpenActions}
      />
    )
    const link = screen.getByRole('link')
    fireEvent.pointerDown(link, {
      pointerType: 'touch',
      clientX: 10,
      clientY: 10,
    })
    vi.advanceTimersByTime(499)
    expect(onOpenActions).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onOpenActions).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(link, { key: 'ContextMenu' })
    expect(onOpenActions).toHaveBeenCalledTimes(2)
  })

  it('cancels the long press when the finger moves more than 8px', () => {
    vi.useFakeTimers()
    const onOpenActions = vi.fn()
    render(
      <PhoneRecordRow
        row={row}
        definition={definition}
        onOpenActions={onOpenActions}
      />
    )
    const link = screen.getByRole('link')
    fireEvent.pointerDown(link, {
      pointerType: 'touch',
      clientX: 10,
      clientY: 10,
    })
    fireEvent.pointerMove(link, {
      pointerType: 'touch',
      clientX: 10,
      clientY: 20,
    })
    vi.advanceTimersByTime(600)
    expect(onOpenActions).not.toHaveBeenCalled()
  })
})
