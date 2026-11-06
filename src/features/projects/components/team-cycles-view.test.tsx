/** @vitest-environment jsdom */

import { render, screen } from '@testing-library/react'
import type { Cycle, Issue } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import { TeamCyclesView } from './team-cycles-view'

const cycle = (id: string, status: Cycle['status'], n: number) =>
  ({
    id,
    name: `Cycle ${n}`,
    status,
    teamId: 't1',
    startsAt: 1_700_000_000 + n * 1000,
    endsAt: 1_700_500_000 + n * 1000,
    progress: {
      total: 4,
      started: 1,
      completed: 2,
      estimatePoints: 8,
      startedEstimatePoints: 2,
      completedEstimatePoints: 4,
      scopeAdded: 1,
      scopeRemoved: 0,
    },
  }) as unknown as Cycle
const issue = { id: 'i1', identifier: 'T-1', title: 'Ship', cycleId: 'a' } as Issue

describe('TeamCyclesView', () => {
  it('groups cycles and lists current issues', () => {
    render(
      <TeamCyclesView
        teamId="t1"
        enabled
        cycles={[cycle('a', 'active', 1), cycle('b', 'upcoming', 2), cycle('c', 'completed', 0)]}
        issues={[issue]}
      />
    )
    expect(screen.getByRole('heading', { name: 'Current' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Upcoming' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Past' })).toBeTruthy()
    expect(screen.getByText('T-1 · Ship')).toBeTruthy()
    expect(screen.getAllByText(/2 of 4 done \(50%\)/)).toHaveLength(3)
  })

  it('shows empty and error states', () => {
    const { unmount } = render(
      <TeamCyclesView teamId="t1" enabled={false} cycles={[]} issues={[]} />
    )
    expect(screen.getByRole('status')).toHaveTextContent('not enabled')
    unmount()
    render(
      <TeamCyclesView teamId="t1" enabled cycles={[]} issues={[]} loadError="Nope" />
    )
    expect(screen.getByText('Nope')).toBeTruthy()
  })
})
