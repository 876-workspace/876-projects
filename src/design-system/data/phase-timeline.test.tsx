/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PhaseTimeline, type TimelineItem } from './phase-timeline'

afterEach(cleanup)

const item = (
  id: string,
  state: TimelineItem['state'],
  extra: Partial<TimelineItem> = {}
): TimelineItem => ({ id, state, title: `Phase ${id}`, ...extra })

describe('PhaseTimeline', () => {
  it('folds leading completed items into an expandable disclosure', () => {
    render(
      <PhaseTimeline
        label="Phases"
        items={[
          item('1', 'completed'),
          item('2', 'completed'),
          item('3', 'current', { summary: 'Writing migrations' }),
          item('4', 'upcoming'),
        ]}
      />
    )
    expect(screen.queryByText('Phase 1')).toBeNull()
    expect(screen.getByText('Writing migrations')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '2 earlier steps' }))
    expect(screen.getByText('Phase 1')).toBeInTheDocument()
  })

  it('draws connectors between items but not after the last one', () => {
    const { container } = render(
      <PhaseTimeline
        label="Phases"
        items={[
          item('1', 'current'),
          item('2', 'upcoming'),
          item('3', 'upcoming'),
        ]}
      />
    )
    const rows = container.querySelectorAll('li')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.querySelector('[data-timeline-connector]')).not.toBeNull()
    expect(rows[2]!.querySelector('[data-timeline-connector]')).toBeNull()
  })

  it('shows state and reason for blocked items, and no summary for upcoming', () => {
    render(
      <PhaseTimeline
        label="Phases"
        items={[
          item('1', 'blocked', { reason: 'Waiting on review', summary: 'x' }),
          item('2', 'upcoming', { summary: 'hidden' }),
        ]}
      />
    )
    expect(screen.getByText('Blocked')).toBeInTheDocument()
    expect(screen.getByText(/Waiting on review/)).toBeInTheDocument()
    expect(screen.queryByText('hidden')).toBeNull()
  })

  it('only spins the current icon and respects reduced motion', () => {
    const { container } = render(
      <PhaseTimeline
        label="Phases"
        items={[item('1', 'current'), item('2', 'stopped')]}
      />
    )
    const spinners = container.querySelectorAll(
      'svg.motion-safe\\:animate-spin'
    )
    expect(spinners).toHaveLength(1)
  })
})
