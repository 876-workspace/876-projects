import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LiveScopeCard } from './live-scope-card'
import { liveScope } from '../live-fixtures'
import { homeLiveScopes } from '../visible-scopes'

afterEach(cleanup)
describe('task-centric Live card', () => {
  it('shows five Tasks as the sole progress denominator and never lists its root as a subagent', () => {
    const scope = liveScope()
    scope.progress.steps = { total: 3, currentIndex: 2 }
    scope.progress.tasks = {
      total: 5,
      completed: 2,
      inProgress: 1,
      blocked: 0,
      failed: 0,
    }
    render(<LiveScopeCard scope={scope} now={1000} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuemax',
      '5'
    )
    expect(screen.getByText('2/5 · 1 active')).toBeTruthy()
    expect(screen.getByLabelText('1 executing')).toHaveTextContent('1')
    expect(screen.queryByText(/executing/)).toBeNull()
    expect(screen.queryByText(/Step \d|Run #|Subagents/)).toBeNull()
    expect(screen.getByTestId('agent-meta')).toHaveTextContent('Codex')
  })
  it('owns the executing count inside the agent identity group', () => {
    const scope = liveScope()
    render(<LiveScopeCard scope={scope} now={1000} />)
    const group = screen.getByTestId('agent-identity')
    expect(group).toContainElement(screen.getByTestId('agent-count'))
    expect(group).toContainElement(screen.getByTestId('agent-model-name'))
    expect(group).toContainElement(screen.getByTestId('agent-meta'))
  })
  it('renders an embedded run as a flat block without a card surface', () => {
    const scope = liveScope()
    const { container } = render(
      <LiveScopeCard scope={scope} now={1000} variant="embedded" />
    )
    const article = container.querySelector('article')!
    expect(article.className).not.toContain('rounded-')
    expect(article.className).not.toContain('border')
    expect(article.className).not.toContain('bg-surface')
    expect(article.className).toContain('@container')
    expect(screen.getByText('Truthful Live Delivery Tracking')).toBeTruthy()
  })
  it('shows the active task headline and skips system tasks', () => {
    const scope = liveScope()
    scope.progress.current = [
      {
        id: 't1',
        title: 'Verify Live presence',
        taskClass: 'system',
        status: 'in-progress',
        startedAt: 900,
        completedAt: null,
      },
      {
        id: 't2',
        title: 'Map native Muse event classes',
        activeForm: 'Mapping native Muse event classes',
        taskClass: 'work',
        status: 'in-progress',
        startedAt: 900,
        completedAt: null,
      },
    ]
    scope.currentWork[0]!.currentStep = {
      id: 's1',
      key: 'research',
      title: 'Research runtime events',
      status: 'running',
    }
    render(<LiveScopeCard scope={scope} now={1000} />)
    expect(screen.queryByText('Verify Live presence')).toBeNull()
    expect(screen.getByText('Mapping native Muse event classes')).toBeTruthy()
  })
  it('falls back to Working instead of repeating the title as the description', () => {
    const scope = liveScope()
    scope.scope.title = 'Dashboard work'
    scope.progress.current = []
    render(<LiveScopeCard scope={scope} now={1000} />)
    expect(screen.getAllByText('Dashboard work')).toHaveLength(1)
    expect(screen.getByText('Working')).toBeTruthy()
  })
  it('humanizes a raw machine event instead of leaking it as primary copy', () => {
    const scope = liveScope()
    scope.lifecycle!.state = 'live'
    scope.currentWork = []
    scope.recentEvents = [
      {
        id: 'e1',
        type: 'execution.started',
        at: 970,
        summary: 'execution.started',
        issueIdentifier: 'PROJ-1',
      },
    ]
    render(<LiveScopeCard scope={scope} now={1000} />)
    expect(screen.getByText('Execution started')).toBeTruthy()
    expect(screen.queryByText('execution.started')).toBeNull()
  })
  it('renders no Recent activity section when expanded', () => {
    const scope = liveScope()
    scope.progress.current = [
      {
        id: 't1',
        title: 'Current task',
        status: 'in-progress',
        startedAt: 900,
        completedAt: null,
      },
    ]
    scope.recentEvents = [
      {
        id: 'e1',
        type: 'verification.passed',
        at: 970,
        summary: 'verification.passed',
        issueIdentifier: 'PROJ-1',
      },
    ]
    render(<LiveScopeCard scope={scope} now={1000} />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.queryByText('Recent activity')).toBeNull()
    expect(screen.queryByText('verification.passed')).toBeNull()
    expect(screen.queryByText('Verification passed')).toBeNull()
  })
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
    expect(screen.getByText('Verifying')).toBeTruthy()
    expect(screen.getByText('Run tests, typechecks and lint')).toBeTruthy()
    expect(screen.queryByText('Implementing')).toBeNull()
    expect(screen.queryByText(/Run #/)).toBeNull()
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
    expect(screen.getByRole('region', { name: 'Todos' })).toBeTruthy()
    expect(
      screen.getByRole('link', { name: scope.scope.title }).getAttribute('href')
    ).toBe('/milestones/milestone-1')
    expect(
      screen.queryByText(/View Issue|View Run|View Project|Base:|Branch:/)
    ).toBeNull()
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
    expect(screen.getByText(/No signal/)).toBeTruthy()
  })
  it('renders the server display state instead of No signal when present', () => {
    const scope = liveScope()
    scope.signal = { state: 'stale', lastSeenAt: 900 }
    scope.currentWork[0]!.activeExecutions[0]!.displayState = {
      state: 'quiet',
      reasonCode: 'quiet',
      evidence: [],
    }
    render(<LiveScopeCard scope={scope} now={1000} />)
    expect(screen.getByText(/Quiet/)).toBeTruthy()
    expect(screen.queryByText('No signal')).toBeNull()
  })
  it('keeps raw runtime activity out of compact semantic work', () => {
    const scope = liveScope()
    scope.currentWork[0]!.activeExecutions[0]!.currentActivity = {
      activity: 'Running tests',
      at: 988,
    }
    render(<LiveScopeCard scope={scope} now={1000} />)
    expect(screen.queryByText('Running tests')).toBeNull()
  })
  it('hides the activity line without projection activity', () => {
    const scope = liveScope()
    scope.currentWork[0]!.activeExecutions[0]!.currentActivity = null
    const { container } = render(<LiveScopeCard scope={scope} now={1000} />)
    expect(container.querySelector('a[href*="section=runtime"]')).toBeNull()
  })
  it('caps Home at three and orders actionable states first', () => {
    const scopes = Array.from({ length: 6 }, () => liveScope())
    scopes[0]!.lifecycle!.state = 'needs-attention'
    scopes[5]!.lifecycle!.state = 'blocked'
    expect(homeLiveScopes(scopes)).toHaveLength(3)
    expect(homeLiveScopes(scopes)[0]).toBe(scopes[1])
    expect(
      homeLiveScopes(scopes).some(
        (scope) => scope.lifecycle?.state === 'needs-attention'
      )
    ).toBe(false)
  })
})
