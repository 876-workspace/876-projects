import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LiveScopeCard } from './live-scope-card'
import { liveScope } from '../live-fixtures'
import { homeLiveScopes } from '../visible-scopes'

afterEach(cleanup)
describe('task-centric Live card', () => {
  it('keeps verification visible with a check icon and the actual check stage', () => {
    const scope = liveScope()
    scope.lifecycle!.state = 'verifying'
    scope.signal = { state: 'live', lastSeenAt: 990 }
    scope.currentWork[0]!.currentStep = {
      id: 'checks',
      key: 'verify',
      title: 'Run tests, typechecks and lint',
      status: 'running',
    }
    const { container } = render(<LiveScopeCard scope={scope} now={1000} />)
    expect(screen.getByText('verifying')).toBeTruthy()
    const stage = screen.getByLabelText('Current verification stage')
    expect(stage.textContent).toBe('Run tests, typechecks and lint')
    expect(stage.querySelector('[aria-hidden]')).not.toBeNull()
    expect(container.querySelector('article')).not.toBeNull()
    expect(screen.queryByText('No signal')).toBeNull()
  })
  it('renders the full project name, one agent row, and no absent-context placeholders', () => {
    const scope = liveScope()
    scope.project.name = '876 Projects'
    render(<LiveScopeCard scope={scope} now={1000} />)
    expect(screen.getByText('876 Projects')).toBeTruthy()
    expect(screen.queryByText('No cycle assigned')).toBeNull()
    expect(screen.queryByText('No Phase')).toBeNull()
    expect(screen.queryByText(/agent executing/)).toBeNull()
    expect(screen.getAllByText('GPT 6 Sol')).toHaveLength(1)
    expect(screen.queryByRole('progressbar')).toBeNull()
    fireEvent.click(screen.getByRole('button'))
    expect(screen.queryByRole('heading', { name: 'Executions' })).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Open Milestone' }).getAttribute('href')
    ).toBe('/milestones/milestone-1')
  })
  it('keeps the current-work timer stable across presence refetches and scopes expansion to the Run', () => {
    const scope = liveScope()
    scope.clocks = {
      liveSince: 800,
      currentWorkStartedAt: 900,
      lastMeaningfulActivityAt: 950,
    }
    scope.signal = { state: 'live', lastSeenAt: 990 }
    const { container, rerender } = render(
      <LiveScopeCard scope={scope} now={1000} />
    )
    const before = container.querySelector('time')?.getAttribute('datetime')
    fireEvent.click(screen.getByRole('button'))
    rerender(
      <LiveScopeCard
        scope={{ ...scope, signal: { state: 'live', lastSeenAt: 1020 } }}
        now={1025}
      />
    )
    expect(container.querySelector('time')?.getAttribute('datetime')).toBe(
      before
    )
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe(
      'true'
    )
    const next = structuredClone(scope)
    next.currentWork[0]!.run!.id = 'next-run'
    rerender(<LiveScopeCard scope={next} now={1025} />)
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe(
      'false'
    )
  })
  it('renders hostile task text as inert text and presence only when degraded', () => {
    const scope = liveScope()
    scope.progress.tasks = {
      total: 3,
      completed: 1,
      inProgress: 1,
      blocked: 0,
      failed: 0,
    }
    scope.progress.current = [
      {
        id: 't1',
        title: '<script>alert(1)</script>',
        status: 'in-progress',
        startedAt: 900,
        completedAt: null,
      },
    ]
    scope.signal = { state: 'stale', lastSeenAt: 900 }
    const { container } = render(<LiveScopeCard scope={scope} now={1000} />)
    expect(screen.getByText('<script>alert(1)</script>')).toBeTruthy()
    expect(container.querySelector('script')).toBeNull()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe(
      '1 of 3 tasks complete'
    )
    expect(screen.getByText(/last seen/i)).toBeTruthy()
    expect(screen.getAllByText('No signal')).toHaveLength(1)
  })
  it('caps Home at three and orders actionable states first', () => {
    const scopes = Array.from({ length: 6 }, () => liveScope())
    scopes[0]!.lifecycle!.state = 'needs-attention'
    scopes[5]!.lifecycle!.state = 'blocked'
    expect(homeLiveScopes(scopes)).toHaveLength(3)
    expect(homeLiveScopes(scopes)[0]).toBe(scopes[5])
    expect(
      homeLiveScopes(scopes).some(
        (scope) => scope.lifecycle?.state === 'needs-attention'
      )
    ).toBe(false)
  })
})
