import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LiveScopeCard } from './live-scope-card'
import { liveScope } from '../live-fixtures'
import { homeLiveScopes } from '../visible-scopes'

afterEach(cleanup)

describe('Live delivery cards', () => {
  it('leads with the Milestone result and exposes issue rail progress', () => {
    render(<LiveScopeCard scope={liveScope()} now={1000} />)
    expect(
      screen.getByRole('heading', { name: 'Truthful Live Delivery Tracking' })
    ).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe(
      '4 of 7 issues complete'
    )
    expect(screen.queryByText('No cycle assigned')).toBeNull()
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe(
      'false'
    )
  })
  it('expands direct work without inventing Briefs and keeps actions separate', () => {
    render(<LiveScopeCard scope={liveScope()} now={1000} />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe(
      'true'
    )
    expect(screen.queryByRole('heading', { name: 'Briefs' })).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Open Milestone' }).getAttribute('href')
    ).toBe('/milestones/milestone-1')
    expect(
      screen.getByRole('link', { name: 'Open current Issue' })
    ).toBeTruthy()
  })
  it('shows real ordered Briefs and their assigned workers', () => {
    const scope = liveScope()
    scope.currentWork[0]!.briefs = [
      {
        id: 'brief-1',
        title: 'Verify mobile behavior',
        position: 0,
        status: 'running',
        assignedExecutionId: 'execution-1',
      },
    ]
    scope.currentWork[0]!.activeExecutions[0]!.briefId = 'brief-1'
    render(<LiveScopeCard scope={scope} now={1000} />)
    expect(
      screen.getByText('Brief 1 of 1, Verify mobile behavior')
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('heading', { name: 'Briefs' })).toBeTruthy()
    expect(screen.getByText('Verify mobile behavior')).toBeTruthy()
  })
  it('leads with the observed lease, not a stale running status', () => {
    const scope = liveScope()
    const stale = {
      ...scope.currentWork[0]!.activeExecutions[0]!,
      id: 'execution-stale',
      modelName: 'Stale Model',
      status: 'running',
      lastActivityAt: 995,
      presence: {
        state: 'stale',
        basis: 'activity',
        lastActivityAt: 500,
        ageSeconds: 500,
        expiresAt: null,
      },
    } as const
    const live = {
      ...scope.currentWork[0]!.activeExecutions[0]!,
      id: 'execution-live',
      modelName: 'Live Model',
      status: 'running',
      lastActivityAt: 990,
    }
    scope.currentWork[0]!.activeExecutions = [stale, live] as never
    scope.executions = [stale, live] as never
    render(<LiveScopeCard scope={scope} now={1000} />)
    expect(screen.getByText('Live Model')).toBeTruthy()
    expect(screen.queryByText('Stale Model')).toBeNull()
  })
  it('labels unfinished executions by observed presence, not status', () => {
    const scope = liveScope()
    scope.currentWork[0]!.activeExecutions[0]!.status = 'running'
    render(<LiveScopeCard scope={scope} now={1000} />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText(/live for/)).toBeTruthy()
    expect(screen.queryByText(/running for/)).toBeNull()
    cleanup()
    const staleScope = liveScope()
    staleScope.currentWork[0]!.activeExecutions[0]!.presence = {
      state: 'stale',
      basis: 'activity',
      lastActivityAt: 500,
      ageSeconds: 500,
      expiresAt: null,
    }
    render(<LiveScopeCard scope={staleScope} now={1000} />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText(/open for/)).toBeTruthy()
  })
  it('limits Home cards and filters attention with the same selection used by counters', () => {
    const scopes = Array.from({ length: 6 }, () => liveScope())
    scopes[0]!.lifecycle!.state = 'needs-attention'
    scopes[5]!.lifecycle!.state = 'completed-recently'
    expect(homeLiveScopes(scopes)).toHaveLength(5)
    expect(
      homeLiveScopes(scopes).some(
        (scope) => scope.lifecycle?.state === 'needs-attention'
      )
    ).toBe(false)
  })
})
