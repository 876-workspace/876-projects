/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { DecisionInboxItem } from '@876/projects/contracts'
import { DecisionLog } from './decision-log'

function item(
  id: string,
  title: string,
  status: string,
  planId = 'pl_1',
  planKey = 'PLAN'
) {
  return {
    id,
    title,
    status,
    planId,
    planKey,
    displayId: '#0008',
    decidedAt: 1700000000,
    scope: { label: 'Roadmap' },
  } as unknown as DecisionInboxItem
}

afterEach(cleanup)

describe('DecisionLog', () => {
  const decisions = [
    item('d1', 'Use queues', 'accepted'),
    item('d2', 'Use cron', 'proposed'),
    item('d3', 'Use SQL', 'accepted', 'pl_2', 'OTHER'),
  ]

  it('lists every decision with id, link and date', () => {
    render(<DecisionLog projectId="prj_1" decisions={decisions} />)
    expect(screen.getAllByText('#0008')).toHaveLength(3)
    expect(screen.getByRole('link', { name: 'Use queues' })).toHaveAttribute(
      'href',
      '/projects/prj_1/decisions/d1'
    )
  })

  it('filters by status via the single Filter menu and displays an active chip', () => {
    render(<DecisionLog projectId="prj_1" decisions={decisions} />)
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.click(screen.getByLabelText('Proposed'))
    expect(screen.getByText('Use cron')).toBeVisible()
    expect(screen.queryByText('Use queues')).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Remove status filter' })
    ).toBeInTheDocument()
  })

  it('filters by plan via the single Filter menu', () => {
    render(<DecisionLog projectId="prj_1" decisions={decisions} />)
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.change(screen.getByLabelText('Plan'), {
      target: { value: 'pl_2' },
    })
    expect(screen.getByText('Use SQL')).toBeVisible()
    expect(screen.queryByText('Use cron')).toBeNull()
  })
})
