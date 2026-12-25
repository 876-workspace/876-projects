/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import { isLiveSession, toPresenceCard } from './adapter'
import { AgentRow } from './agent-row'
import { LiveScopeCard } from './live-scope-card'

afterEach(cleanup)

const NOW = 1_767_225_660
const at = '2026-01-01T00:00:00.000Z'
const field = (value: string | null) => ({ value, source: null })

function session(id: string, over: Partial<AgentSession> = {}): AgentSession {
  return {
    id,
    rootId: id,
    parentId: null,
    depth: 0,
    projectId: 'p',
    issueId: 'i',
    issueKey: 'PROJ-1',
    runId: 'r',
    goalId: null,
    title: `Work of ${id}`,
    stage: 'implementing',
    executionStatus: 'running',
    state: 'active',
    outcome: null,
    summary: null,
    note: null,
    identity: {
      harness: field('claude-code'),
      harnessVersion: field(null),
      model: field('claude-sonnet-5-5'),
      reasoningEffort: field(null),
      role: 'orchestrator',
    },
    taskCounts: { total: 0, done: 0 },
    currentTask: null,
    startedAt: at,
    lastActivityAt: at,
    endedAt: null,
    ...over,
  } as AgentSession
}

const nested = session('nested', {
  parentId: 'launcher',
  rootId: 'launcher',
  depth: 1,
})
const launcher = session('launcher', { children: [nested] })
const independent = session('own', {
  runId: 'own-run',
  launchedBy: { sessionId: 'launcher', title: 'Work of launcher' },
})

describe('independent orchestrators in the live view', () => {
  it('is its own root card naming who launched it', () => {
    expect(
      [launcher, independent, nested].filter((s) => isLiveSession(s, NOW))
    ).toEqual([launcher, independent])

    render(<LiveScopeCard model={toPresenceCard(independent, NOW)} now={NOW} />)

    expect(screen.getByTestId('launched-by')).toHaveTextContent(
      'Launched by Work of launcher'
    )
  })

  it('names the launching session by id when it has no title to show', () => {
    const card = toPresenceCard(
      session('own', { launchedBy: { sessionId: 'agex_far', title: null } }),
      NOW
    )

    expect(card.launchedBy).toBe('agex_far')
  })

  it('says nothing about a launcher on any other root', () => {
    render(<LiveScopeCard model={toPresenceCard(launcher, NOW)} now={NOW} />)

    expect(screen.queryByTestId('launched-by')).toBeNull()
  })

  it('marks a nested orchestrator row, and no other row', () => {
    const [lead, child] = toPresenceCard(launcher, NOW).executions

    render(<AgentRow execution={child!} now={NOW} />)
    expect(screen.getByTestId('agent-role')).toHaveTextContent('Orchestrator')
    cleanup()

    render(<AgentRow execution={lead!} now={NOW} />)
    expect(screen.queryByTestId('agent-role')).toBeNull()
    cleanup()

    render(
      <AgentRow execution={{ ...child!, role: 'implementer' }} now={NOW} />
    )
    expect(screen.queryByTestId('agent-role')).toBeNull()
  })
})
