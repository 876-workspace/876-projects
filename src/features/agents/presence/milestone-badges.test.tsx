/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MilestoneBadges } from './milestone-badges'

describe('MilestoneBadges', () => {
  it('links earned milestones to their evidence', () => {
    render(
      <MilestoneBadges
        milestones={[
          {
            kind: 'pr-merged',
            at: 1,
            source: {
              type: 'development-link',
              id: 'pr',
              url: 'https://example.com/pr/1',
            },
          },
          {
            kind: 'report-filed',
            at: 2,
            source: {
              type: 'execution-report',
              id: 'report',
              url: '/reports/report',
            },
          },
        ]}
      />
    )
    expect(screen.getByRole('link', { name: 'PR merged' })).toHaveAttribute(
      'href',
      'https://example.com/pr/1'
    )
    expect(screen.getByRole('link', { name: 'Report filed' })).toHaveAttribute(
      'href',
      '/reports/runs/report'
    )
    expect(screen.queryByText('Deployed')).not.toBeInTheDocument()
  })
  it('shows no placeholder when no evidence exists', () => {
    render(<MilestoneBadges milestones={[]} />)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })
  it('links a plan milestone to its task in the run', () => {
    render(
      <MilestoneBadges
        runId="run"
        milestones={[
          {
            kind: 'plan-posted',
            at: 1,
            source: { type: 'run-task', id: 'task', url: '/v1/task' },
          },
        ]}
      />
    )
    expect(screen.getByRole('link', { name: 'Plan posted' })).toHaveAttribute(
      'href',
      '/runs/run?section=tasks#task-task'
    )
  })
  it('celebrates newly observed merged evidence, not initial evidence', () => {
    const milestone = {
      kind: 'pr-merged' as const,
      at: 1,
      source: { type: 'development-link' as const, id: 'pr', url: '/pr' },
    }
    const { rerender } = render(<MilestoneBadges milestones={[]} />)
    rerender(<MilestoneBadges milestones={[milestone]} />)
    expect(
      screen.getByRole('link', { name: 'PR merged' }).parentElement
    ).toHaveClass('live-delivery-celebrate')
  })
})
