import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'

import { WeeklyTimeGrid, WeeklyTimeGridSkeleton } from './weekly-time-grid.js'
import type { WeeklyGridRow } from './weekly-time-grid.js'

const CONTEXTS = [{ value: 'ctx-1', label: 'Acme website' }]

function rows(): WeeklyGridRow[] {
  return [
    { key: 'row-1', contextValue: 'ctx-1', minutes: [60, 30, 0, 0, 0, 0, 0] },
    { key: 'row-2', contextValue: null, minutes: [15, 0, 45, 0, 0, 0, 0] },
  ]
}

describe('WeeklyTimeGrid', () => {
  it('renders seven day columns from weekStartsOn', () => {
    render(
      <WeeklyTimeGrid
        weekLabel="Week of Sep 14"
        weekStartsOn={1}
        rows={rows()}
        contextOptions={CONTEXTS}
        onChange={vi.fn()}
      />
    )

    for (const name of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
      expect(screen.getByText(name)).toBeInTheDocument()
    }
  })

  it('shows row, day, and grand totals', () => {
    render(
      <WeeklyTimeGrid
        weekLabel="Week of Sep 14"
        rows={rows()}
        contextOptions={CONTEXTS}
        onChange={vi.fn()}
      />
    )

    expect(screen.getByText('Week total 2:30')).toBeInTheDocument()
    expect(screen.getByText('1:30')).toBeInTheDocument()
    expect(screen.getByText('1:00')).toBeInTheDocument()
    expect(screen.getByText('1:15')).toBeInTheDocument()
    expect(screen.getByText('0:30')).toBeInTheDocument()
    expect(screen.getByText('0:45')).toBeInTheDocument()
  })

  it('emits minutes per day when a cell changes', () => {
    const onChange = vi.fn()
    render(
      <WeeklyTimeGrid
        weekLabel="Week of Sep 14"
        rows={rows()}
        contextOptions={CONTEXTS}
        onChange={onChange}
      />
    )

    fireEvent.change(screen.getByLabelText('Mon hours for row 1'), {
      target: { value: '2:00' },
    })

    expect(onChange).toHaveBeenCalledWith([
      { ...rows()[0], minutes: [120, 30, 0, 0, 0, 0, 0] },
      rows()[1],
    ])
  })

  it('ignores unparseable cell input', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <WeeklyTimeGrid
        weekLabel="Week of Sep 14"
        rows={rows()}
        contextOptions={CONTEXTS}
        onChange={onChange}
      />
    )

    await user.type(screen.getByLabelText('Mon hours for row 1'), 'abc')

    expect(onChange).not.toHaveBeenCalled()
  })

  it('adds and removes rows', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <WeeklyTimeGrid
        weekLabel="Week of Sep 14"
        rows={rows()}
        contextOptions={CONTEXTS}
        onChange={onChange}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Add row' }))
    const added = onChange.mock.calls[0][0]
    expect(added).toHaveLength(3)
    expect(added[2].minutes).toEqual([0, 0, 0, 0, 0, 0, 0])

    await user.click(screen.getByRole('button', { name: 'Remove row 1' }))
    const removed = onChange.mock.calls[1][0]
    expect(removed).toHaveLength(1)
    expect(removed[0].key).toBe('row-2')
  })

  it('changes a row context', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <WeeklyTimeGrid
        weekLabel="Week of Sep 14"
        rows={rows()}
        contextOptions={CONTEXTS}
        onChange={onChange}
      />
    )

    await user.selectOptions(screen.getByLabelText('Context for row 2'), 'ctx-1')

    expect(onChange).toHaveBeenCalledWith([
      rows()[0],
      { ...rows()[1], contextValue: 'ctx-1' },
    ])
  })

  it('moves across cells with Tab', async () => {
    const user = userEvent.setup()
    render(
      <WeeklyTimeGrid
        weekLabel="Week of Sep 14"
        rows={rows()}
        contextOptions={CONTEXTS}
        onChange={vi.fn()}
      />
    )

    screen.getByLabelText('Mon hours for row 1').focus()
    await user.tab()

    expect(screen.getByLabelText('Tue hours for row 1')).toHaveFocus()
  })

  it('moves between cells with arrow keys and Enter', async () => {
    const user = userEvent.setup()
    render(
      <WeeklyTimeGrid
        weekLabel="Week of Sep 14"
        rows={rows()}
        contextOptions={CONTEXTS}
        onChange={vi.fn()}
      />
    )

    screen.getByLabelText('Mon hours for row 1').focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByLabelText('Tue hours for row 1')).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(screen.getByLabelText('Tue hours for row 2')).toHaveFocus()

    await user.keyboard('{ArrowLeft}')
    expect(screen.getByLabelText('Mon hours for row 2')).toHaveFocus()

    await user.keyboard('{ArrowUp}')
    expect(screen.getByLabelText('Mon hours for row 1')).toHaveFocus()
  })

  it('renders a grid skeleton', () => {
    const { container } = render(<WeeklyTimeGridSkeleton />)

    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0)
  })
})
