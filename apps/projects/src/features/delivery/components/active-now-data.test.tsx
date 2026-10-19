import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ list: vi.fn(), active: vi.fn() }))

vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { active: { list: mocks.list } } },
}))

vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: { active: mocks.active },
}))

afterEach(() => {
  vi.useRealTimers()
})

const { ActiveNowData } = await import('./active-now-data')

function item(id: string, blocked = false) {
  return {
    issue: {
      id,
      identifier: id,
      title: `Title ${id}`,
      status: 'in-progress',
      assigneeUserId: null,
    },
    project: { id: 'project-1', key: 'PROJ', name: 'Projects' },
    milestone: null,
    cycle: null,
    run: {
      id: `run-${id}`,
      number: 1,
      title: `Run ${id}`,
      status: 'implementing',
    },
    currentStep: null,
    stepProgress: null,
    activeExecutions: [],
    taskCounts: {
      total: 0,
      pending: 0,
      inProgress: 0,
      blocked: 0,
      completed: 0,
      canceled: 0,
      skipped: 0,
      failed: 0,
    },
    verification: { passed: 0, failed: 0, pending: 0, skipped: 0 },
    branch: null,
    blocked,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({ data: { data: [item('A-1')] }, error: null })
})

describe('ActiveNowData', () => {
  it('reads bounded active work including Runs without fresh presence', async () => {
    render(await ActiveNowData({ orgId: 'org_1', limit: 5 }))

    expect(mocks.list).toHaveBeenCalledWith('org_1', {
      limit: 5,
      liveOnly: false,
    })
    expect(screen.getByText('A-1')).toBeInTheDocument()
  })

  it('marks blocked work in text rather than color alone', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [item('A-2', true)] },
      error: null,
    })

    render(await ActiveNowData({ orgId: 'org_1' }))

    expect(screen.getByText('Blocked')).toBeInTheDocument()
  })

  it('shows Milestone, Cycle, Run, and registered agents in the active list', async () => {
    const active = {
      ...item('PROJ-7'),
      milestone: {
        id: 'milestone-1',
        key: 'planning-v1',
        name: 'Planning V1',
        status: 'open',
      },
      cycle: {
        id: 'cycle-1',
        number: 3,
        name: 'October Cycle',
        startsAt: 100,
        endsAt: 200,
      },
      activeExecutions: [
        {
          id: 'execution-1',
          role: 'implementer',
          status: 'running',
          modelProviderKey: null,
          modelKey: 'mimo-v2.6-flash',
          rawModelIdentifier: 'Mimo v2.6 Flash',
          reasoningEffort: 'xhigh',
          rawReasoningEffort: null,
          harnessKey: 'cline',
          routeKey: null,
          startedAt: 100,
          lastActivityAt: 100,
          sessionLastSeenAt: 100,
          presence: {
            state: 'live',
            lastActivityAt: 100,
            ageSeconds: 0,
            expiresAt: 160,
          },
          reportStatus: null,
          harnessSessionId: 'session-1',
        },
      ],
      currentStep: {
        id: 'step-1',
        key: 'capture-flow',
        title: 'Capture flow',
        status: 'running',
      },
      stepProgress: { currentIndex: 2, total: 4 },
      taskCounts: {
        total: 4,
        pending: 1,
        inProgress: 1,
        blocked: 0,
        completed: 2,
        canceled: 0,
        skipped: 0,
        failed: 0,
      },
      verification: { passed: 1, failed: 1, pending: 2, skipped: 0 },
      branch: 'feature/live-plan-workspace',
    }
    mocks.list.mockResolvedValue({
      data: {
        object: 'list',
        data: [active],
        has_more: false,
        total_count: 1,
        url: '/delivery/active',
      },
      error: null,
    })

    render(await ActiveNowData({ orgId: 'org_1' }))

    expect(screen.getByRole('link', { name: 'Planning V1' })).toHaveAttribute(
      'href',
      '/milestones/milestone-1'
    )
    expect(screen.getByRole('link', { name: 'October Cycle' })).toHaveAttribute(
      'href',
      '/cycles/cycle-1'
    )
    expect(screen.getByText('Run #1 · implementing')).toBeInTheDocument()
    expect(
      screen.getByText('Step 2/4: Capture flow · running')
    ).toBeInTheDocument()
    expect(screen.getByText(/Tasks: 2\/4 complete/)).toBeInTheDocument()
    expect(
      screen.getByText(/Branch: feature\/live-plan-workspace/)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Verification: 1 passed · 1 failed/)
    ).toBeInTheDocument()
    expect(screen.getByText(/Mimo v2\.6 Flash/)).toBeInTheDocument()
    expect(screen.getByText(/implementer/)).toBeInTheDocument()
    expect(screen.getByText(/Live/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'cline' })).toHaveAttribute(
      'href',
      '/delivery/executions/execution-1'
    )
  })

  it('keeps a nonterminal Run visible when its execution presence is stale', async () => {
    const stale = {
      ...item('PROJ-8'),
      activeExecutions: [
        {
          id: 'execution-stale',
          role: 'implementer',
          status: 'running',
          modelProviderKey: null,
          modelKey: 'gpt-6-sol',
          rawModelIdentifier: null,
          reasoningEffort: null,
          rawReasoningEffort: null,
          harnessKey: 'codex-cli',
          routeKey: null,
          startedAt: 100,
          lastActivityAt: 100,
          sessionLastSeenAt: 100,
          presence: {
            state: 'stale',
            lastActivityAt: 100,
            ageSeconds: 600,
            expiresAt: null,
          },
          reportStatus: null,
          harnessSessionId: 'session-stale',
        },
      ],
    }
    mocks.list.mockResolvedValue({
      data: {
        object: 'list',
        data: [stale],
        has_more: false,
        total_count: 1,
        url: '/delivery/active',
      },
      error: null,
    })

    render(await ActiveNowData({ orgId: 'org_1' }))

    expect(screen.getByText('PROJ-8')).toBeInTheDocument()
    expect(
      screen.getByText(/No signal · recorded Execution status: running/)
    ).toBeInTheDocument()
  })

  it('loads later active-work pages without dropping the selected Issue cursor', async () => {
    mocks.list.mockResolvedValue({
      data: {
        object: 'list',
        data: [item('PROJ-1')],
        has_more: true,
        total_count: null,
        url: '/delivery/active',
      },
      error: null,
    })
    mocks.active.mockResolvedValue({
      data: {
        object: 'list',
        data: [item('PROJ-2')],
        has_more: false,
        total_count: null,
        url: '/delivery/active',
      },
      error: null,
    })

    render(await ActiveNowData({ orgId: 'org_1', limit: 1 }))

    await act(async () => {
      screen.getByRole('button', { name: 'Load more active work' }).click()
    })

    expect(mocks.active).toHaveBeenCalledWith(1, undefined, false, 'PROJ-1')
    expect(screen.getByText('PROJ-1')).toBeInTheDocument()
    expect(screen.getByText('PROJ-2')).toBeInTheDocument()
  })

  it('renders an empty state as text when nothing is active', async () => {
    mocks.list.mockResolvedValue({ data: { data: [] }, error: null })

    render(await ActiveNowData({ orgId: 'org_1' }))

    expect(screen.getByText('Nothing active right now')).toBeInTheDocument()
  })

  it('banners a failure while preserving the section shell', async () => {
    mocks.list.mockResolvedValue({
      data: null,
      error: { code: 'projects/tenant-not-found', message: 'No org.' },
    })

    render(await ActiveNowData({ orgId: 'org_1' }))

    expect(
      screen.getByText('Active work could not be loaded')
    ).toBeInTheDocument()
  })
})

describe('Active Now polling', () => {
  it('retains successful rows when a refresh fails and recovers on the next interval', async () => {
    vi.useFakeTimers()
    mocks.active
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'network/offline', message: 'Offline' },
      })
      .mockResolvedValueOnce({ data: { data: [item('A-2')] }, error: null })
    const view = render(await ActiveNowData({ orgId: 'org_1', limit: 5 }))
    await act(() => vi.advanceTimersByTimeAsync(20000))
    expect(screen.getByText('A-1')).toBeInTheDocument()
    expect(screen.getByText('Offline')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(20000))
    expect(screen.queryByText('A-1')).not.toBeInTheDocument()
    expect(screen.getByText('A-2')).toBeInTheDocument()
    expect(screen.queryByText('Offline')).not.toBeInTheDocument()
    view.unmount()
    await act(() => vi.advanceTimersByTimeAsync(20000))
    expect(mocks.active).toHaveBeenCalledTimes(2)
  })

  it('pauses while hidden and refreshes when visible without overlapping requests', async () => {
    vi.useFakeTimers()
    let hidden = true
    const visibility = vi
      .spyOn(document, 'hidden', 'get')
      .mockImplementation(() => hidden)
    let resolve!: (value: unknown) => void
    mocks.active.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done
        })
    )
    const view = render(await ActiveNowData({ orgId: 'org_1' }))
    await act(() => vi.advanceTimersByTimeAsync(20000))
    expect(mocks.active).not.toHaveBeenCalled()
    hidden = false
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(() => vi.advanceTimersByTimeAsync(40000))
    expect(mocks.active).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolve({ data: { data: [] }, error: null })
    })
    expect(screen.getByText('Nothing active right now')).toBeInTheDocument()
    view.unmount()
    visibility.mockRestore()
  })
})
