import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  activeDeliveryWorkListSchema,
  activeDeliveryWorkSchema,
  type ActiveDeliveryWork,
} from '@876/projects/contracts'
import { fetchLegacyLiveWork } from '@/lib/client/live-snapshot'
import { HomeDashboard } from './home-dashboard'

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

vi.mock('@/design-system/primitives/projects-card', () => ({
  // Keeps the card boundary class so section-anatomy assertions can tell
  // headings rendered above a card from content rendered inside one.
  ProjectsCard: ({ children }: { children: React.ReactNode }) => (
    <div className="rounded-card">{children}</div>
  ),
}))

vi.mock('@/design-system/surfaces/projects-notice', () => ({
  ProjectsNotice: () => null,
}))

vi.mock('@876/ai-branding/react', () => ({
  AiBrandIcon: () => null,
}))

vi.mock('@/features/delivery/lib/execution-attribution', () => ({
  resolveExecutionAttribution: () => ({
    harness: { iconKey: null, name: 'Codex' },
    model: { name: 'Model' },
    reasoningEffort: null,
    role: 'implementer',
  }),
}))

vi.mock('@/features/live/components/live-delivery-section', () => ({
  LiveDeliverySection: () => null,
}))

vi.mock('@/features/live/hooks/use-live-delivery', () => ({
  useLiveDelivery: () => ({
    scopes: [],
    now: 1000,
    failed: false,
    freshness: 'fresh',
    lastSuccessAt: 1000,
  }),
}))

vi.mock('@/lib/client/live-snapshot', () => ({
  fetchLegacyLiveWork: vi.fn(),
}))

function work(
  presence: ActiveDeliveryWork['presence'] = {
    state: 'offline',
    lastActivityAt: 990,
    ageSeconds: 10,
    expiresAt: null,
  },
  run: ActiveDeliveryWork['run'] = null,
  executionStatus: 'running' | 'queued' | null = null
) {
  const activeExecutions =
    executionStatus || presence?.state === 'live'
      ? [
          {
            id: 'execution-1',
            role: 'implementer' as const,
            status: executionStatus ?? ('running' as const),
            modelKey: 'gpt-6-sol',
            rawModelIdentifier: null,
            harnessKey: 'codex-cli',
            routeKey: null,
            startedAt: 900,
            lastActivityAt: 990,
            sessionLastSeenAt: null,
            presence:
              executionStatus === 'queued'
                ? {
                    state: 'offline' as const,
                    lastActivityAt: 990,
                    ageSeconds: 10,
                    expiresAt: null,
                  }
                : presence,
            reportStatus: null,
            harnessSessionId: null,
          },
        ]
      : []

  return activeDeliveryWorkSchema.parse({
    object: 'projects.active-delivery-work',
    issue: {
      id: 'issue-1',
      identifier: 'PROJ-546',
      title: 'Started issue without live execution',
      status: 'in-progress',
      assigneeUserId: null,
    },
    project: { id: 'project-1', key: 'PROJ', name: 'Projects' },
    result: null,
    cycle: null,
    run,
    currentStep: null,
    orchestrator: null,
    activeExecutions,
    branch: null,
    latestActivity: { type: null, at: 990 },
    presence,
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
    harnessSession: null,
    developmentLinks: [],
    blocked: false,
  })
}

function list(items: ActiveDeliveryWork[]) {
  return activeDeliveryWorkListSchema.parse({
    object: 'list',
    data: items,
    has_more: false,
    url: '/v1/delivery/active',
    total_count: items.length,
  })
}

function renderHome(
  items: ActiveDeliveryWork[] = [],
  initialStatus: 'ok' | 'error' = 'ok'
) {
  return render(
    <HomeDashboard
      canViewDelivery
      initialActive={{ data: list(items), error: null }}
      initialNow={initialStatus === 'ok' ? 1000 : null}
      initialStatus={initialStatus}
      summary={{
        mine: 0,
        open: 0,
        activeRuns: 0,
        activeExecutions: 0,
        dueSoon: 0,
      }}
      issues={[]}
      projects={[]}
      reports={[]}
    />
  )
}

it('derives the Live summary from the last confirmed canonical snapshot', () => {
  render(
    <HomeDashboard
      canViewDelivery
      initialActive={{ data: list([]), error: null }}
      initialScopes={[]}
      initialNow={1000}
      summary={{
        mine: 11,
        open: 23,
        activeRuns: 17,
        activeExecutions: 18,
        dueSoon: 9,
      }}
      issues={[]}
      projects={[]}
      reports={[]}
    />
  )
  const active = screen.getByRole('link', { name: 'Live0' })
  expect(active.textContent).toContain('0')
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  vi.mocked(fetchLegacyLiveWork).mockReset()
  vi.spyOn(Math, 'random').mockReturnValue(0)
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Home live delivery', () => {
  it('shows an unknown Live summary and no confirmed empty after a failed server seed', () => {
    renderHome([], 'error')
    expect(screen.getByRole('link', { name: 'Live—' })).toBeTruthy()
    expect(screen.queryByText('No active Runs or agents right now.')).toBeNull()
    expect(screen.getByRole('status').textContent).toContain(
      'Live status couldn’t be refreshed'
    )
  })
  it('does not render an offline Started Issue with no Run', () => {
    renderHome([work()])

    expect(
      screen.queryByText('Started issue without live execution')
    ).toBeNull()
    expect(screen.getByText('No active Runs or agents right now.')).toBeTruthy()
  })

  it.each([
    ['recent', 950, null],
    ['idle', 800, null],
    ['stale', 990, null],
    ['offline', 990, null],
    ['offline nonterminal Run', 990, 'implementing'],
  ] as const)(
    'hides %s work from the Home live rows',
    (name, activityAt, runStatus) => {
      const presence = {
        state:
          name === 'offline nonterminal Run'
            ? 'offline'
            : name === 'stale'
              ? 'stale'
              : name,
        lastActivityAt: activityAt,
        ageSeconds: 1000 - activityAt,
        expiresAt: null,
      } as const
      const attempt = runStatus
        ? {
            id: 'run-1',
            number: 1,
            title: 'Older attempt',
            status: runStatus,
            strategy: 'direct' as const,
            startedAt: 900,
            harnessSessionId: null,
            executionPattern: 'direct' as const,
            baseRevision: null,
            result: null,
            completionSummary: null,
            completedAt: null,
          }
        : null
      renderHome([work(presence, attempt)])

      expect(
        screen.queryByText('Started issue without live execution')
      ).toBeNull()
    }
  )

  it('requests strict-live work on refresh and keeps a broad offline response hidden', async () => {
    vi.mocked(fetchLegacyLiveWork).mockResolvedValue({
      kind: 'ok',
      etag: null,
      serverNow: 1000,
      data: list([work()]),
    })
    renderHome()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(75)
    })

    expect(fetchLegacyLiveWork).toHaveBeenCalledWith({
      hard: true,
      etag: null,
      signal: expect.any(AbortSignal),
    })
    expect(
      screen.queryByText('Started issue without live execution')
    ).toBeNull()
    expect(screen.getByText('No active Runs or agents right now.')).toBeTruthy()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(25_001)
    })
    expect(fetchLegacyLiveWork).toHaveBeenCalledTimes(2)
  })

  it('retains the last observed row through errors then collapses without claiming empty', async () => {
    const livePresence = {
      state: 'live' as const,
      lastActivityAt: 990,
      ageSeconds: 10,
      expiresAt: 1006,
    }
    const attempt = {
      id: 'run-1',
      number: 1,
      title: 'Current attempt',
      status: 'implementing' as const,
      strategy: 'direct' as const,
      startedAt: 900,
      harnessSessionId: null,
      executionPattern: 'direct' as const,
      baseRevision: null,
      result: null,
      completionSummary: null,
      completedAt: null,
    }
    vi.mocked(fetchLegacyLiveWork).mockResolvedValue({
      kind: 'error',
      status: 503,
    })
    renderHome([work(livePresence, attempt)])

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })

    expect(fetchLegacyLiveWork).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000)
    })

    expect(
      screen.getByText('Started issue without live execution')
    ).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain(
      'Live status couldn’t be refreshed'
    )
    expect(screen.getByRole('link', { name: 'Live1' })).toBeTruthy()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(601_000)
    })

    expect(
      screen.queryByText('Started issue without live execution')
    ).toBeNull()
    expect(screen.queryByText('No active Runs or agents right now.')).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('last confirmed')
  })

  it('hides queued-only work without live presence', () => {
    const offline = {
      state: 'offline' as const,
      lastActivityAt: 990,
      ageSeconds: 10,
      expiresAt: null,
    }
    renderHome([work(offline, null, 'queued')])

    expect(
      screen.queryByText('Started issue without live execution')
    ).toBeNull()
  })

  it('keeps genuinely live work and derives its row and Run count together', () => {
    const livePresence = {
      state: 'live' as const,
      lastActivityAt: 990,
      ageSeconds: 10,
      expiresAt: 1100,
    }
    const attempt = {
      id: 'run-1',
      number: 1,
      title: 'Current attempt',
      status: 'implementing' as const,
      strategy: 'direct' as const,
      startedAt: 900,
      harnessSessionId: null,
      executionPattern: 'direct' as const,
      baseRevision: null,
      result: null,
      completionSummary: null,
      completedAt: null,
    }
    renderHome([work(livePresence, attempt)])

    expect(
      screen.getByText('Started issue without live execution')
    ).toBeTruthy()
    expect(screen.getByText('1 live agent · 1 run')).toBeTruthy()
  })
})

describe('Home section anatomy', () => {
  it('renders section titles above their cards, not inside them', () => {
    renderHome()

    for (const name of [
      'Live & active work',
      'My work',
      'Projects',
      'Recently completed',
    ]) {
      const heading = screen.getByRole('heading', { level: 2, name })
      const section = heading.closest('section')
      expect(section).not.toBeNull()
      expect(heading.closest('.rounded-card')).toBeNull()
      expect(section!.querySelector('.rounded-card')).not.toBeNull()
    }
  })

  it('aligns See all links with the section headings', () => {
    renderHome()

    const links = screen.getAllByRole('link', { name: 'See all' })
    expect(links.map((link) => link.getAttribute('href')).sort()).toEqual([
      '/delivery',
      '/issues',
      '/projects',
      '/reports/delivery',
    ])
    for (const link of links) {
      expect(link.closest('.rounded-card')).toBeNull()
    }
  })

  it('keeps empty states inside the content cards', () => {
    renderHome()

    for (const text of [
      'Nothing assigned to you.',
      'No active projects.',
      'Completed Runs and reports will appear here.',
    ]) {
      expect(screen.getByText(text).closest('.rounded-card')).not.toBeNull()
    }
  })
})
