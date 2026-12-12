import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { AgentSessionRuntime } from '@876/projects/contracts'
import { fleet, machine, NOW } from '@/features/fleet/fleet-fixtures'
import type { PresenceExecution } from '@/features/agents/presence/types'
import { FleetFactsProvider } from './fleet-facts'
import { SessionFleetLine } from './session-fleet-line'

afterEach(cleanup)

const iso = (seconds: number) => new Date(seconds * 1000).toISOString()

function execution(
  overrides: Partial<PresenceExecution> = {}
): PresenceExecution {
  return {
    id: 'exec_1',
    parentId: null,
    depth: 0,
    startedAt: NOW - 600,
    finishedAt: null,
    lastActivityAt: NOW - 10,
    state: 'live',
    live: true,
    harnessName: 'Claude Code',
    harnessIconKey: null,
    modelName: 'Sonnet',
    modelIconKey: null,
    title: 'Fix the queue',
    todos: [],
    taskCounts: { total: 0, completed: 0, inProgress: 0 },
    role: null,
    reasoning: null,
    currentTask: null,
    runtime: {
      provider: 'local',
      authority: 'projects',
      accessMode: null,
      machineId: 'machine_1',
    },
    ...overrides,
  }
}

function renderLine(
  value: PresenceExecution,
  status = fleet({
    machines: [
      machine({
        stopCandidates: [
          {
            pid: 41,
            startTime: '1',
            harness: 'claude',
            cwd: null,
            executionId: 'exec_1',
            reason: 'No activity for 3 hours and no terminal attached.',
          },
        ],
        t3LinkedEnvironments: [
          { id: 'env_1', url: 'https://t3.example.test/env' },
        ],
      }),
    ],
    suspendedRoutes: [
      {
        id: 'route_1',
        scopeKey: 'k',
        harnessKey: 'claude',
        accountRef: 'acct_1',
        model: null,
        bucket: 'subscription',
        status: 'suspended',
        reason: 'quota',
        resetAt: NOW + 2 * 3600,
        detail: null,
        observedAt: NOW - 60,
        observedByExecutionId: 'exec_9',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
  })
) {
  return render(
    <FleetFactsProvider fleet={status}>
      <SessionFleetLine execution={value} now={NOW} />
    </FleetFactsProvider>
  )
}

const watched: AgentSessionRuntime = {
  source: 'hook',
  observerHealth: 'healthy',
  openTurnStartedAt: null,
  currentTool: null,
  filesTouched: { count: 0, recent: [] },
  tokens: null,
  lastActivityAt: iso(NOW - 10),
  waiting: null,
  endClass: null,
}

describe('SessionFleetLine', () => {
  it('names the machine and keeps provenance out of sight', () => {
    renderLine(execution({ runtimeSummary: watched }))
    expect(screen.getByTestId('machine-chip')).toHaveTextContent('worker-1')
    expect(screen.queryByText('Managed')).toBeNull()
    expect(screen.getByTestId('last-activity').title).toMatch(
      /^Managed: .* · Data source: Hooks$/
    )
  })

  it.each([
    ['observed', 'Observed'],
    ['external', 'Self-reported'],
  ])('reads %s authority as "%s" in the tooltip', (authority, label) => {
    renderLine(
      execution({
        runtimeSummary: watched,
        runtime: {
          provider: 'local',
          authority,
          accessMode: null,
          machineId: 'machine_1',
        },
      })
    )
    expect(screen.queryByText(label)).toBeNull()
    expect(screen.getByTestId('last-activity').title).toMatch(
      new RegExp(`^${label}: `)
    )
  })

  it('shows nothing for a queued worker', () => {
    const { container } = renderLine(execution({ queued: true }))
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the machine as offline or draining in the chip', () => {
    renderLine(execution(), fleet({ machines: [machine({ online: false })] }))
    expect(screen.getByTestId('machine-chip')).toHaveTextContent(
      'worker-1 · Offline'
    )
    cleanup()
    renderLine(execution(), fleet({ machines: [machine({ draining: true })] }))
    expect(screen.getByTestId('machine-chip')).toHaveTextContent(
      'worker-1 · Draining'
    )
  })

  it('names no machine the fleet does not list', () => {
    renderLine(execution(), fleet({ machines: [] }))
    expect(screen.queryByTestId('machine-chip')).toBeNull()
  })

  it('flags a stop candidate and reveals its reason on tap', () => {
    renderLine(execution())
    const badge = screen.getByTestId('stop-candidate-badge')
    expect(badge).toHaveAttribute(
      'title',
      'No activity for 3 hours and no terminal attached.'
    )
    expect(badge).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(badge)
    expect(badge).toHaveAttribute('aria-expanded', 'true')
    expect(
      screen.getByText('No activity for 3 hours and no terminal attached.')
    ).toBeVisible()
    expect(screen.getByText('Can be stopped')).toBeInTheDocument()
  })

  it('does not flag an ended session as stoppable', () => {
    renderLine(execution({ state: 'ended', live: false }))
    expect(screen.queryByText('Can be stopped')).toBeNull()
  })

  it('links a T3 thread to its environment, and shows the thread name when no address is known', () => {
    renderLine(
      execution({
        runtime: {
          provider: 't3',
          authority: 'observed',
          accessMode: null,
          machineId: 'machine_1',
          threadRef: 'thr_7',
        },
      })
    )
    const link = screen.getByRole('link', { name: 'Open T3 thread thr_7' })
    expect(link).toHaveAttribute('href', 'https://t3.example.test/env')
    cleanup()
    renderLine(
      execution({
        runtime: {
          provider: 't3',
          authority: 'observed',
          accessMode: null,
          machineId: 'machine_1',
          threadRef: 'thr_7',
        },
      }),
      fleet({ machines: [machine()] })
    )
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText(/T3 thread thr_7/)).toBeInTheDocument()
  })

  it('refuses a non-http environment address from a session', () => {
    renderLine(
      execution({
        runtime: {
          provider: 't3',
          authority: 'observed',
          accessMode: null,
          machineId: 'machine_1',
          threadRef: 'thr_7',
          metadata: { environmentUrl: 'javascript:alert(1)' },
        },
      }),
      fleet({ machines: [machine()] })
    )
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('shows what the agent is doing, with files on tap', () => {
    const runtimeSummary: AgentSessionRuntime = {
      source: 'transcript',
      observerHealth: 'healthy',
      openTurnStartedAt: iso(NOW - 30),
      currentTool: {
        name: 'Edit',
        category: 'editing',
        startedAt: iso(NOW - 4),
      },
      filesTouched: { count: 2, recent: ['src/a.ts', 'src/b.ts'] },
      tokens: { in: 2000, out: 500, cached: 0 },
      lastActivityAt: iso(NOW - 400),
      waiting: { reason: 'approval', since: iso(NOW - 60), detail: null },
      endClass: null,
    }
    renderLine(execution({ runtimeSummary }))
    const activity = screen.getByTestId('runtime-activity')
    expect(
      within(activity).getByText('Waiting for approval')
    ).toBeInTheDocument()
    expect(within(activity).getByText(/Edit for 4s/)).toBeInTheDocument()
    expect(screen.getByTestId('last-activity')).toHaveAttribute(
      'data-amber',
      'true'
    )
    expect(within(activity).queryByText(/Source/)).toBeNull()
    expect(screen.getByTestId('last-activity').title).toContain(
      'Data source: Transcript'
    )
    expect(screen.getByText('src/a.ts')).not.toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Files touched 2' }))
    expect(screen.getByText('src/a.ts')).toBeVisible()
  })

  it('says Not observable and never Idle when the harness cannot be watched', () => {
    renderLine(
      execution({
        runtimeSummary: {
          source: 'none',
          observerHealth: 'unsupported',
          openTurnStartedAt: null,
          currentTool: null,
          filesTouched: { count: 0, recent: [] },
          tokens: null,
          lastActivityAt: null,
          waiting: null,
          endClass: null,
        },
      })
    )
    expect(screen.getByText('Not observable')).toBeInTheDocument()
    expect(screen.queryByText(/idle/i)).toBeNull()
    expect(screen.queryByTestId('last-activity')).toBeNull()
  })

  it('shows the bucket and reset time of a session that ended out of quota', () => {
    renderLine(
      execution({
        id: 'exec_9',
        state: 'ended',
        live: false,
        runtimeSummary: {
          source: 'stream',
          observerHealth: 'stopped',
          openTurnStartedAt: null,
          currentTool: null,
          filesTouched: { count: 0, recent: [] },
          tokens: null,
          lastActivityAt: iso(NOW - 60),
          waiting: null,
          endClass: 'quota',
        },
      })
    )
    expect(screen.getByTestId('quota-end')).toHaveTextContent(
      /Out of quota.*claude\/subscription.*resets \d{1,2}:\d\d\s?[AP]M( UTC)? \(in 2h\)/
    )
  })
})
