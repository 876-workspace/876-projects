import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

import type {
  HealthReport,
  ProjectHealthRow,
} from '@/features/reports/types'
import { ProjectHealthTable } from './project-health-table.js'

function makeRow(overrides?: Partial<ProjectHealthRow>): ProjectHealthRow {
  return {
    projectId: 'prj_1',
    name: 'Apollo',
    health: 'on-track',
    progressPercent: 40,
    overdue: 0,
    openItems: 5,
    budgetConsumedPercent: 20,
    ...overrides,
  }
}

function makeReport(rows: ProjectHealthRow[]): HealthReport {
  return { object: 'projects.health-report', data: rows }
}

function statusChipFor(label: string): HTMLElement {
  const chip = screen.getByText(label).closest('[data-tone]')
  if (!chip) throw new Error(`No status chip for ${label}`)
  return chip as HTMLElement
}

describe('ProjectHealthTable', () => {
  it('links each project to the detail path', () => {
    render(
      <ProjectHealthTable
        report={makeReport([makeRow()])}
        projectHrefBase="/app/projects"
      />
    )

    expect(screen.getByRole('link', { name: 'Apollo' })).toHaveAttribute(
      'href',
      '/app/projects/prj_1'
    )
  })

  it('encodes the project id in the href', () => {
    render(
      <ProjectHealthTable
        report={makeReport([makeRow({ projectId: 'prj/one two' })])}
        projectHrefBase="/app/projects"
      />
    )

    expect(screen.getByRole('link', { name: 'Apollo' })).toHaveAttribute(
      'href',
      '/app/projects/prj%2Fone%20two'
    )
  })

  it('renders on-track quietly as plain status text, not a pill or control', () => {
    render(
      <ProjectHealthTable
        report={makeReport([makeRow({ health: 'on-track' })])}
        projectHrefBase="/app/projects"
      />
    )

    const label = screen.getByText('On track')
    expect(label).toHaveClass('text-fg-muted')
    expect(label.closest('[data-tone]')).toBeNull()
    expect(label.closest('a, button')).toBeNull()
  })

  it('renders at-risk and off-track exceptions as toned status chips', () => {
    render(
      <ProjectHealthTable
        report={makeReport([
          makeRow({ projectId: 'prj_1', health: 'at-risk' }),
          makeRow({
            projectId: 'prj_2',
            name: 'Borealis',
            health: 'off-track',
          }),
        ])}
        projectHrefBase="/app/projects"
      />
    )

    expect(statusChipFor('At risk')).toHaveAttribute('data-tone', 'warning')
    expect(statusChipFor('Off track')).toHaveAttribute('data-tone', 'negative')
  })

  it('folds the Health column when multiple rows share the same health', () => {
    render(
      <ProjectHealthTable
        report={makeReport([
          makeRow({ projectId: 'prj_1', health: 'on-track' }),
          makeRow({ projectId: 'prj_2', name: 'Borealis', health: 'on-track' }),
        ])}
        projectHrefBase="/app/projects"
      />
    )

    expect(screen.getByText('All On track')).toBeInTheDocument()
    expect(
      screen.queryByRole('columnheader', { name: 'Health' })
    ).not.toBeInTheDocument()
  })

  it('renders an unknown health quietly as muted text', () => {
    render(
      <ProjectHealthTable
        report={makeReport([makeRow({ health: 'unknown' })])}
        projectHrefBase="/app/projects"
      />
    )

    const label = screen.getByText('Unknown')
    expect(label).toHaveClass('text-fg-muted')
    expect(label.closest('[data-tone]')).toBeNull()
  })

  it('renders progress and budget consumption percentages', () => {
    render(
      <ProjectHealthTable
        report={makeReport([
          makeRow({ progressPercent: 42, budgetConsumedPercent: 85 }),
        ])}
        projectHrefBase="/app/projects"
      />
    )

    expect(screen.getByText('42%')).toBeInTheDocument()
    expect(screen.getByText('85%')).toBeInTheDocument()
  })

  it('renders an em dash for missing progress and budget', () => {
    render(
      <ProjectHealthTable
        report={makeReport([
          makeRow({ progressPercent: null, budgetConsumedPercent: null }),
        ])}
        projectHrefBase="/app/projects"
      />
    )

    expect(screen.getAllByText('—')).toHaveLength(2)
  })

  it('flags overdue and over-budget rows', () => {
    render(
      <ProjectHealthTable
        report={makeReport([
          makeRow({ overdue: 3, budgetConsumedPercent: 120 }),
        ])}
        projectHrefBase="/app/projects"
      />
    )

    expect(screen.getByText('3')).toHaveClass('text-bad')
    expect(screen.getByText('120%')).toHaveClass('text-bad')
  })

  it('renders a short empty state', () => {
    render(
      <ProjectHealthTable
        report={makeReport([])}
        projectHrefBase="/app/projects"
      />
    )

    expect(screen.getByText('No projects to report')).toBeInTheDocument()
  })
})
