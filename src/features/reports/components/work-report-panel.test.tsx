import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { WorkReport } from '@/features/reports/types'
import { WorkReportPanel } from './work-report-panel.js'

function makeReport(overrides?: Partial<WorkReport>): WorkReport {
  return {
    object: 'projects.work-report',
    period: { from: 1704067200, to: 1706745600 },
    byState: [
      { key: 'todo', label: 'Todo', count: 8 },
      { key: 'in-progress', label: 'In Progress', count: 4 },
      { key: 'done', label: 'Done', count: 2 },
    ],
    byType: [{ key: 'task', label: 'Task', count: 14 }],
    byAssignee: [{ key: 'usr_1', label: 'Ada', count: 14 }],
    overdue: 0,
    total: 14,
    ...overrides,
  }
}

describe('WorkReportPanel', () => {
  it('renders the item and overdue totals in a Console KPI strip', () => {
    render(<WorkReportPanel report={makeReport({ overdue: 3 })} />)

    const items = screen.getByText('Items').parentElement as HTMLElement
    expect(within(items).getByText('14')).toBeInTheDocument()

    const overdue = screen.getByText('Overdue').parentElement as HTMLElement
    expect(within(overdue).getByText('3')).toBeInTheDocument()
  })

  it('renders previous-period deltas only when a previous report is provided', () => {
    const { container, rerender } = render(
      <WorkReportPanel report={makeReport({ total: 14, overdue: 2 })} />
    )
    expect(container.querySelectorAll('[data-slot="delta-pill"]')).toHaveLength(
      0
    )

    rerender(
      <WorkReportPanel
        report={makeReport({ total: 14, overdue: 2 })}
        previousReport={makeReport({ total: 10, overdue: 4 })}
      />
    )
    const deltas = container.querySelectorAll('[data-slot="delta-pill"]')
    expect(deltas).toHaveLength(2)
    expect(deltas[0]).toHaveTextContent('40.0%')
    expect(deltas[0]).toHaveAttribute('data-tone', 'positive')
    expect(deltas[1]).toHaveTextContent('50.0%')
    expect(deltas[1]).toHaveAttribute('data-tone', 'positive')
  })

  it('flags an overdue count', () => {
    render(<WorkReportPanel report={makeReport({ overdue: 3 })} />)

    const overdue = screen.getByText('Overdue').parentElement as HTMLElement
    expect(within(overdue).getByText('3')).toHaveClass('text-bad')
  })

  it('leaves a zero overdue count unflagged', () => {
    render(<WorkReportPanel report={makeReport()} />)

    const overdue = screen.getByText('Overdue').parentElement as HTMLElement
    expect(within(overdue).getByText('0')).not.toHaveClass('text-bad')
  })

  it('renders the state, type, and assignee Console RankedList tiles', () => {
    render(<WorkReportPanel report={makeReport()} />)

    expect(screen.getByRole('heading', { name: 'By state' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'By type' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'By assignee' })
    ).toBeInTheDocument()
    expect(screen.getByText('In Progress')).toBeInTheDocument()
  })

  it('renders Console share bars proportional to each breakdown total', () => {
    render(<WorkReportPanel report={makeReport()} />)

    const stateRegion = screen.getByRole('region', { name: 'By state' })
    const shares = stateRegion.querySelectorAll('[data-slot="share"]')
    expect(shares).toHaveLength(3)
    expect(shares[0]).toHaveStyle({ width: '57.14%' })
    expect(shares[1]).toHaveStyle({ width: '28.57%' })
    expect(shares[2]).toHaveStyle({ width: '14.28%' })
  })

  it('renders a short empty message for a breakdown without rows', () => {
    render(<WorkReportPanel report={makeReport({ byAssignee: [] })} />)

    const section = screen.getByRole('region', { name: 'By assignee' })
    expect(within(section).getByText('No items')).toBeInTheDocument()
  })

  it('renders an empty state when nothing is reported', () => {
    render(
      <WorkReportPanel
        report={makeReport({
          total: 0,
          overdue: 0,
          byState: [],
          byType: [],
          byAssignee: [],
        })}
      />
    )

    expect(screen.getByText('No items in this period')).toBeInTheDocument()
    expect(screen.queryByText('By state')).not.toBeInTheDocument()
  })
})
