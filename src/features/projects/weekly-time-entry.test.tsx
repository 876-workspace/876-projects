import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { WeeklyTimeEntry } from './weekly-time-entry.js'

const BASE = {
  weekLabel: 'Aug 31 – Sep 6, 2026',
  rows: [{ key: 'row-1', contextValue: 'prj_1', minutes: [60, 0, 0, 0, 0, 0, 0] }],
  contextOptions: [{ value: 'prj_1', label: 'Website rebuild' }],
  onChange: () => {},
  onSaveWeek: () => {},
}

describe('WeeklyTimeEntry', () => {
  it('renders seven day columns from the week start', () => {
    render(<WeeklyTimeEntry {...BASE} />)

    expect(screen.getByText('Aug 31 – Sep 6, 2026')).toBeInTheDocument()
    expect(screen.getByLabelText('Mon hours for row 1')).toBeInTheDocument()
    expect(screen.getByLabelText('Sun hours for row 1')).toBeInTheDocument()
  })

  it('emits grid edits to the host', async () => {
    const onChange = vi.fn()
    render(<WeeklyTimeEntry {...BASE} onChange={onChange} />)

    const cell = screen.getByLabelText('Mon hours for row 1')
    await userEvent.clear(cell)
    await userEvent.type(cell, '1:30')
    await userEvent.tab()

    expect(onChange).toHaveBeenCalled()
  })

  it('saves the week through the host callback', async () => {
    const onSaveWeek = vi.fn()
    render(<WeeklyTimeEntry {...BASE} onSaveWeek={onSaveWeek} />)

    await userEvent.click(screen.getByRole('button', { name: 'Save week' }))

    expect(onSaveWeek).toHaveBeenCalledWith(BASE.rows)
  })
})
