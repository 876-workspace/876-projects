import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import { AgentsPage } from './agents-page'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const field = { value: null, source: null }
function root(id: string, extra: Partial<AgentSession> = {}): AgentSession {
  return {
    id,
    rootId: id,
    parentId: null,
    depth: 0,
    projectId: 'project',
    issueId: 'issue',
    issueKey: 'PROJ-1',
    runId: `run_${id}`,
    goalId: null,
    title: `Session ${id}`,
    stage: 'implementing',
    executionStatus: 'running',
    state: 'active',
    outcome: null,
    summary: null,
    note: null,
    identity: {
      harness: { value: 'claude', source: 'observed' },
      harnessVersion: field,
      model: { value: 'claude-sonnet-5-5', source: 'reported' },
      reasoningEffort: field,
      role: 'orchestrator',
      typeName: null,
    },
    runtime: null,
    taskCounts: { done: 0, total: 0 },
    currentTask: null,
    startedAt: '2026-11-15T00:00:00Z',
    lastActivityAt: '2026-11-15T00:00:00Z',
    endedAt: null,
    ...extra,
  }
}
const GENERATED_AT = Date.parse('2026-11-15T00:00:10Z') / 1000

it('groups live sessions by user then project, and switches between Organization and Mine', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: { sessions: [] } }),
    }))
  )
  render(
    <AgentsPage
      initialSessions={[
        root('a'),
        root('b', { userId: 'u_other', userName: 'Sam', issueKey: 'OPS-2' }),
      ]}
      generatedAt={GENERATED_AT}
      viewer={{ id: 'u_me' }}
    />
  )
  // Organization is the default: both the viewer's and teammate's groups appear.
  let groups = screen.getAllByTestId('user-group')
  expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
    'Agents of Me',
    'Agents of Sam',
  ])
  expect(groups[0]).toHaveTextContent('Me')
  expect(groups[0]).toHaveTextContent('1 running')
  expect(within(groups[0]!).getByText('PROJ')).toBeInTheDocument()
  expect(groups[1]).toHaveTextContent('Sam')
  expect(groups[1]).toHaveTextContent('1 running')
  expect(within(groups[1]!).getByText('OPS')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Display' }))
  fireEvent.click(screen.getByRole('button', { name: 'Mine' }))
  groups = screen.getAllByTestId('user-group')
  expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
    'Agents of Me',
  ])
  expect(groups[0]).toHaveTextContent('Me')
  expect(groups[0]).toHaveTextContent('1 running')
  expect(within(groups[0]!).getByText('PROJ')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Organization' }))
  groups = screen.getAllByTestId('user-group')
  expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
    'Agents of Me',
    'Agents of Sam',
  ])
})
