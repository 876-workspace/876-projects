/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import type { AgentSession, UsageSummary } from '@876/projects/contracts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const navMocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: navMocks.push, refresh: navMocks.refresh }),
}))

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: ReactNode
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

import {
  buildRunsGridRows,
  buildRunsUsageQuery,
  buildRunUsageByRunId,
  computeRunsGridFooter,
  type RunsGridColumnKey,
} from './runs-grid-model'
import { RunsGrid } from './runs-grid'
import { RunsWorkspace } from './runs-workspace'

const EMPTY_FIELD = { value: null, source: null }

function makeSession(overrides: Partial<AgentSession> = {}): AgentSession {
  return {
    id: 'agex_1',
    rootId: 'agex_1',
    parentId: null,
    depth: 0,
    projectId: 'prj_1',
    issueId: 'iss_1',
    issueKey: 'PROJ-242',
    runId: 'imprun_1',
    goalId: null,
    title: 'Implement grid view',
    stage: 'implementing',
    executionStatus: 'running',
    state: 'active',
    outcome: null,
    summary: null,
    note: null,
    userId: 'usr_1',
    userName: 'Ada Lovelace',
    identity: {
      harness: { value: 'codex', source: 'observed' },
      harnessVersion: EMPTY_FIELD,
      model: { value: 'gpt-6.2-sol', source: 'reported' },
      reasoningEffort: EMPTY_FIELD,
      role: 'orchestrator',
    },
    taskCounts: { done: 2, total: 5 },
    currentTask: 'Build table',
    startedAt: '2026-11-30T10:00:00Z',
    lastActivityAt: '2026-11-30T10:03:00Z',
    endedAt: '2026-11-30T10:03:00Z',
    runtimeSummary: {
      source: 'stream',
      observerHealth: null,
      openTurnStartedAt: null,
      currentTool: null,
      filesTouched: { count: 0, recent: [] },
      tokens: { in: 1200, out: 800, cached: 500 },
      lastActivityAt: null,
      waiting: null,
      endClass: null,
    },
    ...overrides,
  }
}

const NOW = Math.floor(Date.parse('2026-11-30T10:05:00Z') / 1000)

const USAGE_SUMMARY: UsageSummary = {
  since: '2026-11-01',
  until: '2026-11-30',
  groupBy: 'run',
  groups: [
    {
      key: 'imprun_1',
      inputTokens: 10000,
      cachedInputTokens: 2000,
      cacheWriteTokens: 0,
      outputTokens: 3000,
      reasoningTokens: 0,
      cost: 1.25,
      costBasis: 'api-equivalent',
      currency: 'USD',
      unpricedObservations: 0,
      cacheHitRate: 0.2,
      cacheSavings: 0.01,
    },
    {
      key: 'imprun_2',
      inputTokens: 4000,
      cachedInputTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 1000,
      reasoningTokens: 0,
      cost: 0.75,
      costBasis: 'api-equivalent',
      currency: 'USD',
      unpricedObservations: 0,
      cacheHitRate: 0,
      cacheSavings: 0,
    },
  ],
  limits: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('runs-grid-model', () => {
  it('builds a valid usage.summary query within the 366-day API limit', () => {
    const query = buildRunsUsageQuery(NOW, 90)
    expect(query.groupBy).toBe('run')
    expect(query.until).toBe('2026-11-30')
    expect(query.since).toBe('2026-09-01')

    const clamped = buildRunsUsageQuery(NOW, 500)
    const diffDays =
      (Date.parse(clamped.until!) - Date.parse(clamped.since)) / 86_400_000
    expect(diffDays).toBeLessThan(366)
  })

  it('computes loaded-page averages and sums strictly from API fields without inventing missing cost', () => {
    const usage = buildRunUsageByRunId(USAGE_SUMMARY)
    const rows = buildRunsGridRows({
      sessions: [
        makeSession({
          id: 'agex_1',
          runId: 'imprun_1',
          startedAt: '2026-11-30T10:00:00Z',
          endedAt: '2026-11-30T10:02:00Z',
          outcome: 'completed',
          state: 'ended',
          executionStatus: 'completed',
        }),
        makeSession({
          id: 'agex_2',
          runId: 'imprun_2',
          title: 'Second run',
          startedAt: '2026-11-30T09:50:00Z',
          endedAt: '2026-11-30T09:54:00Z',
          outcome: 'completed',
          state: 'ended',
          executionStatus: 'completed',
        }),
        makeSession({
          id: 'agex_3',
          runId: 'imprun_unpriced',
          title: 'Unpriced run',
          startedAt: '2026-11-30T09:00:00Z',
          endedAt: '2026-11-30T09:03:00Z',
          runtimeSummary: undefined,
        }),
      ],
      now: NOW,
      projectNames: { prj_1: '876 Projects' },
      usageByRunId: usage,
    })

    expect(rows[2]!.costAmount).toBeNull()
    expect(rows[2]!.totalTokens).toBeNull()

    const footer = computeRunsGridFooter(rows)
    expect(footer.recordCount).toBe(3)
    expect(footer.averageDurationSeconds).toBe(180)
    expect(footer.sumCostAmount).toBeCloseTo(2.0)
    expect(footer.sumTokens).toBe(20000)
  })
})

describe('RunsGrid', () => {
  it('renders numbered rows, status pills, agent/owner chips, loaded-page footer, and phone list fallback', () => {
    const usage = buildRunUsageByRunId(USAGE_SUMMARY)
    const rows = buildRunsGridRows({
      sessions: [
        makeSession({
          id: 'agex_1',
          runId: 'imprun_1',
          outcome: 'completed',
          state: 'ended',
          executionStatus: 'completed',
          startedAt: '2026-11-30T10:00:00Z',
          endedAt: '2026-11-30T10:02:00Z',
        }),
        makeSession({
          id: 'agex_2',
          runId: 'imprun_2',
          title: 'Audit design tokens',
          startedAt: '2026-11-30T10:01:00Z',
          lastActivityAt: '2026-11-30T10:04:45Z',
          endedAt: null,
        }),
      ],
      now: NOW,
      projectNames: { prj_1: '876 Projects' },
      usageByRunId: usage,
    })

    const { container } = render(
      <RunsGrid
        rows={rows}
        hiddenColumns={new Set<RunsGridColumnKey>(['tasks'])}
        groupBy="none"
        sortKey="started-desc"
        onSortKeyChange={vi.fn()}
      />
    )

    const table = container.querySelector<HTMLElement>('[data-slot="data-grid-table"]')!
    expect(table).toBeInTheDocument()
    expect(within(table).getByText('1')).toBeInTheDocument()
    expect(within(table).getByText('2')).toBeInTheDocument()
    expect(within(table).getByText('Completed')).toBeInTheDocument()
    expect(within(table).getByText('In progress')).toBeInTheDocument()
    const agentChips = table.querySelectorAll<HTMLElement>(
      '[data-slot="agent-chip"]'
    )
    expect(agentChips.length).toBeGreaterThanOrEqual(2)
    expect(agentChips[0]).not.toHaveTextContent('Codex')
    expect(
      within(agentChips[0]!).getByRole('img', { name: 'Codex' })
    ).toHaveAttribute('title', 'Codex')
    expect(
      table.querySelectorAll('[data-slot="owner-chip"]').length
    ).toBeGreaterThanOrEqual(2)

    const footer = container.querySelector<HTMLElement>('[data-slot="data-table-footer"]')!
    expect(footer).toHaveTextContent('2 runs (loaded page)')
    expect(footer).toHaveTextContent('Page avg 3m')
    expect(footer).toHaveTextContent('Page sum $2.00')
    expect(footer).toHaveTextContent('Page sum 20,000')

    // Phone fallback list renders compact .ds-mrow items and phone summary footer.
    const phoneRows = container.querySelectorAll(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )
    expect(phoneRows).toHaveLength(2)
    expect(
      container.querySelector('[data-slot="data-table-phone-footer"]')
    ).toHaveTextContent('2 runs (loaded page)')
  })

  it('renders inline group headers and hides toggled columns', () => {
    const rows = buildRunsGridRows({
      sessions: [
        makeSession({
          id: 'agex_1',
          runId: 'imprun_1',
          outcome: 'completed',
          state: 'ended',
          executionStatus: 'completed',
        }),
        makeSession({
          id: 'agex_2',
          runId: 'imprun_2',
          title: 'Active worker',
          outcome: null,
          state: 'active',
        }),
      ],
      now: NOW,
    })

    const { container } = render(
      <RunsGrid
        rows={rows}
        hiddenColumns={new Set<RunsGridColumnKey>(['cost', 'tokens', 'tasks'])}
        groupBy="status"
        sortKey="started-desc"
        onSortKeyChange={vi.fn()}
      />
    )

    const groupRows = container.querySelectorAll('[data-slot="data-grid-group"]')
    expect(groupRows).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Cost' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tokens' })).toBeNull()
  })
})

describe('RunsWorkspace', () => {
  it('switches between List and Grid in one toolbar, persists preference, and wires Hide fields / Group / Sort', async () => {
    const nowUnix = Math.floor(Date.now() / 1000)
    const liveIso = new Date((nowUnix - 30) * 1000).toISOString()
    const liveSession = makeSession({
      id: 'agex_1',
      runId: 'imprun_1',
      endedAt: null,
      startedAt: new Date((nowUnix - 180) * 1000).toISOString(),
      lastActivityAt: liveIso,
    })
    const pushState = vi.spyOn(window.history, 'pushState')
    const replaceState = vi.spyOn(window.history, 'replaceState')
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/view-preferences/runs.layout')
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { defaultViewRef: 'system:grid', favoriteViewRefs: [] },
          }),
        }
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { sessions: [liveSession] } }),
      }
    })
    vi.stubGlobal('fetch', fetchMock)

    const { container } = render(
      <RunsWorkspace
        initialSessions={[liveSession]}
        generatedAt={nowUnix}
        projects={[{ id: 'prj_1', name: '876 Projects' }]}
        usageByRunId={buildRunUsageByRunId(USAGE_SUMMARY)}
        viewer={{ id: 'usr_1', name: 'Ada Lovelace' }}
      />
    )

    // Single PageHeader, no nested Agent filters bar.
    expect(
      container.querySelectorAll('[data-slot="page-header"]')
    ).toHaveLength(1)
    expect(screen.queryByLabelText('Agent filters')).toBeNull()

    // Switch to Grid view via ListViewSwitcher.
    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/view-preferences/runs.layout',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            operation: 'set-default',
            viewRef: 'system:grid',
          }),
        })
      )
    )
    expect(pushState).not.toHaveBeenCalled()
    expect(replaceState).not.toHaveBeenCalled()
    expect(
      container.querySelector('[data-slot="data-grid-table"]')
    ).toBeInTheDocument()

    // Toolbar exposes Hide fields, Filter, Group, and Sort in the same row.
    expect(
      screen.getByRole('button', { name: /^Hide fields/ })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Filter/ })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Group runs' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Sort runs' })
    ).toBeInTheDocument()

    // Group by Status renders inline group row and an active chip.
    fireEvent.click(screen.getByRole('button', { name: 'Group runs' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Status' }))
    expect(
      container.querySelectorAll('[data-slot="data-grid-group"]')
    ).toHaveLength(1)
    expect(
      screen.getByRole('button', { name: 'Remove group filter' })
    ).toBeInTheDocument()
  })
})
