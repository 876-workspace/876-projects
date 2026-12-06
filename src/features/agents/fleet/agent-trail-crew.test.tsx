import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { AgentSession, AgentSessionTask } from '@876/projects/contracts'
import { AgentCrew } from './agent-crew'
import { AgentTrail } from './agent-trail'

afterEach(cleanup)

const task = (
  id: string,
  position: number,
  status: AgentSessionTask['status']
): AgentSessionTask => ({ id, title: `Step ${id}`, position, status })

it('lists plan steps in order with the current one marked', () => {
  render(
    <AgentTrail
      tasks={[
        task('c', 2, 'pending'),
        task('a', 0, 'done'),
        task('b', 1, 'in_progress'),
      ]}
    />
  )
  expect(screen.getByText('1 of 3 done')).toBeInTheDocument()
  const steps = within(screen.getByTestId('agent-trail')).getAllByRole(
    'listitem'
  )
  expect(steps.map((step) => step.textContent)).toEqual([
    'Step aDone',
    'Step bIn progress',
    'Step cNot started',
  ])
  expect(steps[1]).toHaveAttribute('aria-current', 'step')
  expect(steps[0]).not.toHaveAttribute('aria-current')
})

it('says so when the plan has no steps', () => {
  render(<AgentTrail tasks={[]} />)
  expect(screen.getByText('No plan tasks reported.')).toBeInTheDocument()
})

it('shows current activity when the session has no plan', () => {
  render(<AgentTrail tasks={[]} activity="Reading files" />)
  expect(screen.getByText('Reading files')).toBeInTheDocument()
  expect(screen.queryByText('No plan tasks reported.')).toBeNull()
})

function child(
  id: string,
  overrides: Partial<AgentSession> = {}
): AgentSession {
  return {
    id,
    rootId: 'root',
    parentId: 'root',
    depth: 1,
    projectId: 'p',
    issueId: 'i',
    issueKey: null,
    runId: 'r',
    goalId: null,
    title: `Child ${id}`,
    stage: 'implementing',
    state: 'active',
    executionStatus: 'running',
    outcome: null,
    summary: null,
    note: null,
    identity: {
      harness: { value: 'claude', source: 'observed' },
      harnessVersion: { value: null, source: null },
      model: { value: 'claude-sonnet-5-5', source: 'reported' },
      reasoningEffort: { value: null, source: null },
      role: 'reviewer',
    },
    taskCounts: { total: 0, done: 0 },
    currentTask: null,
    startedAt: '2026-11-15T00:00:00Z',
    lastActivityAt: '2026-11-15T00:00:00Z',
    endedAt: null,
    ...overrides,
  }
}

const quotaRuntime = {
  source: 'stream',
  observerHealth: 'stopped',
  openTurnStartedAt: null,
  currentTool: null,
  filesTouched: { count: 0, recent: [] as string[] },
  tokens: null,
  lastActivityAt: null,
  waiting: null,
  endClass: 'quota',
} as const

it('shows each sub-agent by the display standard: name, identity, one status and one time', () => {
  const now = Date.parse('2026-11-15T00:00:30Z') / 1000
  const root = child('root', {
    parentId: null,
    depth: 0,
    children: [
      child('live', { title: 'Phase 2: Session lifetime follows policy' }),
      child('quota', {
        state: 'ended',
        outcome: 'failed',
        endedAt: '2026-11-15T00:00:20Z',
        runtimeSummary: quotaRuntime,
      }),
    ],
  })
  render(<AgentCrew session={root} now={now} />)
  const members = screen.getAllByTestId('crew-member')
  expect(members).toHaveLength(2)
  expect(members[0]).toHaveTextContent('Session lifetime follows policy')
  expect(members[0]).not.toHaveTextContent('Phase 2')
  expect(members[0]).not.toHaveTextContent('Claude Code')
  expect(
    within(members[0]!).getByRole('img', { name: 'Claude Code' })
  ).toHaveAttribute('title', 'Claude Code')
  expect(within(members[0]!).getByTestId('crew-identity')).toHaveTextContent(
    /^Claude Sonnet 5\.5$/
  )
  // A role every sub-agent shares, and a separate state badge, are not on the face.
  expect(members[0]).not.toHaveTextContent('reviewer')
  expect(within(members[0]!).getByTestId('crew-face')).toHaveTextContent(
    'Working · running for 30s'
  )
  const quota = within(members[1]!).getByTestId('crew-face')
  expect(quota).toHaveAttribute('data-face', 'out of quota')
  expect(quota.textContent).toMatch(/^Stopped: out of quota · ended /)
  // Out of quota is said once, never as a second end badge.
  expect(members[1]!.textContent?.match(/out of quota/gi)).toHaveLength(1)
  expect(members[1]).not.toHaveTextContent('Ended')
})

it('never puts raw provider text or URLs on a sub-agent row', () => {
  const now = Date.parse('2026-11-15T01:00:00Z') / 1000
  const root = child('root', {
    parentId: null,
    depth: 0,
    children: [
      child('codex', {
        state: 'ended',
        outcome: 'failed',
        endedAt: '2026-11-15T00:39:00Z',
        endReason: {
          reason: 'usage-limit',
          detail:
            "You've hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro) or try again at 9:15 PM.",
        },
        runtimeSummary: quotaRuntime,
      }),
    ],
  })
  render(<AgentCrew session={root} now={now} />)
  const member = screen.getByTestId('crew-member')
  expect(member.textContent).not.toMatch(/https?:|chatgpt|Upgrade|usage limit/i)
  expect(within(member).getByTestId('crew-face')).toHaveTextContent(
    'Stopped: out of quota (resets 9:15 PM) · ended 21m ago'
  )
})

it('renders nothing for a session with no sub-agents', () => {
  const { container } = render(<AgentCrew session={child('root')} now={0} />)
  expect(container).toBeEmptyDOMElement()
})
