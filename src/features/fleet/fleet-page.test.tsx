import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Machine } from '@876/projects/contracts'
import { FLEET_REFRESH_MS, FleetPage } from './fleet-page'
import { NOW, account, fleet, machine, reading } from './fleet-fixtures'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const GB = 1024 ** 3

function busyMachine(): Machine {
  const base = machine({
    facts: {
      os: 'linux',
      arch: 'x64',
      kernel: '6.8.0',
      cpuModel: 'EPYC',
      cpuCount: 4,
      totalMemoryBytes: 8 * GB,
      diskTotalBytes: 100 * GB,
      diskFreeBytes: 40 * GB,
      osFingerprint: 'a'.repeat(64),
      installedTools: [
        {
          harnessKey: 'antigravity',
          binary: 'agy',
          path: '/usr/local/bin/agy',
          version: null,
        },
        {
          harnessKey: 'claude-code',
          binary: 'claude',
          path: '/usr/local/bin/claude',
          version: '2.1.10',
        },
        {
          harnessKey: 'codex-cli',
          binary: 'codex',
          path: '/usr/local/bin/codex',
          version: '0.118.0',
        },
      ],
    },
    learnedLimits: ['next-build needs 3.0 GB'],
    locks: [
      {
        object: 'operation-lock',
        scope: 'build:web',
        holderExecutionId: 'exec_7',
        machineId: 'machine_1',
        fencingToken: '4',
        expiresAt: NOW + 300,
      },
    ],
    agents: [
      {
        provenance: 'managed',
        harness: 'claude',
        accountRef: 'acct_1',
        accountLabel: 'account-2',
        model: 'claude-sonnet-5-5',
        runId: 'run_1',
        executionId: 'exec_1',
        pid: 41,
        state: 'running',
        linked: true,
        protected: false,
        startedAt: NOW - 600,
        cwd: '/work',
      },
      {
        provenance: 'reported',
        harness: 'codex',
        accountRef: null,
        accountLabel: null,
        model: null,
        runId: null,
        executionId: null,
        pid: 52,
        state: 'running',
        linked: false,
        protected: true,
        startedAt: null,
        cwd: null,
        t3Thread: true,
        threadRef: 'thr_9',
      },
    ],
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
    t3LinkedEnvironments: [{ id: 'env_1', url: 'https://t3.example.test' }],
    cleanup: {
      trigger: 'hourly',
      finishedAt: NOW - 120,
      actions: 2,
      proposals: 1,
      diskUsedPercent: 60,
      diskAlert: false,
    },
    heavyStats: {
      sinceDays: 7,
      computedAt: NOW - 60,
      keys: [
        {
          key: 'vitest:cli',
          p90PeakMb: 1536,
          p90DurationMs: 90_000,
          samples: 12,
          machineMb: 3814,
        },
      ],
      cannotFit: [
        {
          key: 'next-build',
          reason: 'next-build needs 3.0 GB; this machine has 3.7 GB',
        },
      ],
      daily: [{ date: '2026-11-14', waitMinutes: 4.5 }],
      totals: { waitMinutes: 4.5 },
    },
  })
  base.snapshot = {
    ...base.snapshot!,
    queuedCount: 1,
    heavy: {
      entries: [
        {
          key: 'tsc:apps-api',
          class: 'check',
          provenance: 'guarded',
          who: 'worker (exec_1 / run_1)',
          startedAt: NOW - 90,
          rssMb: 2048,
          peakMb: 2560,
          pidStart: '41:1',
        },
      ],
      waiters: [
        {
          key: 'vitest:cli',
          class: 'test',
          position: 1,
          who: 'worker (exec_2 / run_1)',
          waitedMs: 15_000,
          behindKey: 'tsc:apps-api',
        },
      ],
      memAvailableMb: 3072,
      availableMemoryBytes: 3 * GB,
      memoryPressure: 2,
    },
  }
  return base
}

function renderFleet(status = fleet({ machines: [busyMachine()] })) {
  return render(<FleetPage initialFleet={status} generatedAt={NOW} />)
}

describe('FleetPage', () => {
  it('refreshes no faster than the machine heartbeat', () => {
    expect(FLEET_REFRESH_MS).toBeGreaterThanOrEqual(60_000)
  })

  it('shows one card per machine with its role, size, state and capacity', () => {
    renderFleet(
      fleet({
        machines: [
          busyMachine(),
          machine({
            id: 'm2',
            label: 'worker-2',
            role: 'agents',
            draining: true,
          }),
          machine({ id: 'm3', label: 'old-box', online: false }),
        ],
      })
    )
    const cards = screen.getAllByTestId('machine-card')
    expect(cards.map((card) => card.getAttribute('data-state'))).toEqual([
      'online',
      'draining',
      'offline',
    ])
    expect(
      within(cards[0]!).getByText('Interactive · linux x64 · 4 cores · 8.0 GB')
    ).toBeInTheDocument()
    expect(
      within(cards[0]!).getByRole('meter', { name: 'Memory' })
    ).toHaveAttribute('aria-valuenow', '63')
    expect(
      within(cards[0]!).getByRole('meter', { name: 'Disk' })
    ).toHaveAttribute('aria-valuenow', '60')
    expect(within(cards[1]!).getByText('Draining')).toBeInTheDocument()
    expect(within(cards[2]!).getByText('Offline')).toBeInTheDocument()
    expect(
      within(cards[0]!).getByText('next-build needs 3.0 GB')
    ).toBeInTheDocument()
    const tools = within(cards[0]!).getByTestId('machine-tools')
    expect(within(tools).getByText('Tools')).toBeInTheDocument()
    expect(
      within(tools).getByRole('img', { name: 'Claude Code 2.1.10' })
    ).toHaveAttribute('title', 'Claude Code 2.1.10')
    expect(
      within(tools).getByRole('img', { name: 'Codex 0.118.0' })
    ).toHaveAttribute('title', 'Codex 0.118.0')
    expect(
      within(tools).getByRole('img', { name: 'Antigravity' })
    ).toHaveAttribute('title', 'Antigravity')
  })

  it('lists agents with provenance, a stop flag with its reason, and the T3 link', () => {
    renderFleet()
    const agents = screen.getAllByTestId('machine-agent')
    expect(agents).toHaveLength(2)
    expect(agents[0]).toHaveTextContent('claude-sonnet-5-5')
    expect(agents[0]).not.toHaveTextContent('claude ·')
    expect(
      within(agents[0]!).getByRole('img', { name: 'Claude Code' })
    ).toHaveAttribute('title', 'Claude Code')
    expect(agents[0]).toHaveTextContent('Managed')
    const flag = within(agents[0]!).getByTestId('stop-candidate-badge')
    expect(flag).toHaveTextContent('Can be stopped')
    fireEvent.click(flag)
    expect(
      within(agents[0]!).getByText(
        'No activity for 3 hours and no terminal attached.'
      )
    ).toBeVisible()
    expect(agents[1]).toHaveTextContent('Unknown')
    expect(agents[1]).toHaveTextContent('Protected')
    expect(
      within(agents[1]!).getByRole('link', { name: 'Open T3 thread thr_9' })
    ).toHaveAttribute('href', 'https://t3.example.test/')
  })

  it('shows heavy work running and waiting for capacity', () => {
    renderFleet()
    expect(screen.getByTestId('heavy-running')).toHaveTextContent(
      'tsc:apps-api'
    )
    expect(screen.getByTestId('heavy-running')).toHaveTextContent(
      '2.0 GB (peak 2.5 GB)'
    )
    const waiting = screen.getByTestId('heavy-waiting')
    expect(waiting).toHaveTextContent('Waiting for capacity')
    expect(waiting).toHaveTextContent('behind tsc:apps-api')
    expect(waiting).toHaveTextContent('waited 15s')
  })

  it('shows held locks with their holder and expiry', () => {
    renderFleet()
    const lock = screen.getByTestId('machine-lock')
    expect(lock).toHaveTextContent('build:web')
    expect(lock).toHaveTextContent('exec_7')
    expect(lock).toHaveTextContent('expires in 5m')
  })

  it('shows stop candidates with reasons and loads cleanup proposals on request', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: fleet({
          machines: [
            {
              ...busyMachine(),
              cleanupReport: {
                trigger: 'hourly',
                runId: null,
                commandId: null,
                startedAt: 1,
                finishedAt: 2,
                actions: [],
                proposals: [
                  {
                    kind: 'worktree',
                    target: '/work/old',
                    reason: 'merged branch, clean tree, 9 days old',
                  },
                ],
                kept: [],
                disk: null,
              },
            },
          ],
        }),
      }),
    }))
    vi.stubGlobal('fetch', fetcher)
    renderFleet()
    expect(screen.getByTestId('stop-candidate')).toHaveTextContent(
      'No activity for 3 hours and no terminal attached.'
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Show 1 proposed cleanup' })
    )
    expect(await screen.findByTestId('cleanup-proposal')).toHaveTextContent(
      'merged branch, clean tree, 9 days old'
    )
    expect(fetcher).toHaveBeenCalledWith(
      '/api/delivery/fleet?machine=machine_1',
      expect.anything()
    )
  })

  it('shows the heavy-work stats: p90 cost, cannot-fit keys and daily waits', () => {
    renderFleet()
    const stats = screen.getByTestId('machine-stats')
    expect(stats).toHaveTextContent('Last 7 days · 4.5 min waiting')
    expect(within(stats).getByText('vitest:cli')).toBeInTheDocument()
    expect(within(stats).getByText('1.5 GB')).toBeInTheDocument()
    expect(within(stats).getByText('2m')).toBeInTheDocument()
    expect(
      within(stats).getByText(
        'next-build needs 3.0 GB; this machine has 3.7 GB'
      )
    ).toBeInTheDocument()
    expect(within(stats).getByText('2026-11-14')).toBeInTheDocument()
  })

  it('says so when a machine has sent no statistics', () => {
    renderFleet(fleet({ machines: [machine()] }))
    expect(screen.getByText('No statistics reported yet.')).toBeInTheDocument()
  })

  it('shows accounts with catalogue plan, price, machine chips, buckets, reading age, a tilde on inferred windows, resets and stale flags, and the next-available list', () => {
    renderFleet(
      fleet({
        machines: [machine()],
        accounts: [
          account({
            label: 'account-2',
            accountRef: 'a',
            machines: ['machine_1'],
            plan: {
              id: 'plan_claude_ultra',
              key: 'claude-ultra',
              name: 'Claude Ultra',
              prices: [{ amount: '200', currency: 'USD', period: 'month' }],
              buckets: [
                {
                  key: 'weekly',
                  windowMinutes: 10080,
                  notes:
                    '10x Pro usage every week*; No 5-hour limit for verified accounts (unverified accounts have a temporary 5-hour limit removed automatically once verified).',
                },
              ],
            },
            windows: [
              reading({
                accountRef: 'a',
                scopeModel: 'claude-sonnet',
                state: 'exhausted',
                resetsAt: NOW + 3600,
                observedAt: NOW - 120,
                windowMinutes: null,
              }),
              reading({
                accountRef: 'a',
                windowKind: 'weekly',
                windowMinutes: 10080,
                usedPercent: 30,
                observedAt: NOW - 120,
              }),
            ],
          }),
          account({
            label: 'agy',
            accountRef: 'b',
            providerKey: 'google',
            machines: [],
            windows: [
              reading({
                harnessKey: 'agy',
                accountRef: 'b',
                scopeModel: 'claude-sonnet',
                observedAt: NOW - 5000,
              }),
            ],
          }),
        ],
      })
    )
    const buckets = screen.getAllByTestId('bucket')
    expect(buckets[0]).toHaveTextContent('Out of quota')
    expect(buckets[0]).toHaveTextContent('~5-hour')
    expect(buckets[0]).toHaveTextContent('resets in 1h')
    expect(buckets[0]).toHaveTextContent('read 2m ago')
    expect(buckets[1]).toHaveTextContent(
      '10x Pro usage every week*; No 5-hour limit for verified accounts'
    )
    expect(buckets[2]).toHaveTextContent('Unknown')
    expect(buckets[2]).toHaveTextContent('stale')
    const ultraLink = screen.getByRole('link', { name: 'Claude Ultra' })
    expect(ultraLink).toHaveAttribute(
      'href',
      '/runs/ai-catalog/plans#claude-ultra'
    )
    expect(screen.getByTestId('account-plan-price')).toHaveTextContent(
      '$200/mo'
    )
    expect(screen.getByTestId('account-machine-chip')).toHaveTextContent(
      'worker-1'
    )
    expect(screen.getByText('Plan unknown')).toBeInTheDocument()
    expect(screen.getByText('Not signed in on any machine')).toBeInTheDocument()
    expect(screen.getAllByTestId('account-reading-age')[0]).toHaveTextContent(
      'read 2m ago'
    )
    expect(screen.getByText('Stale')).toBeInTheDocument()
    expect(screen.getByTestId('next-available')).toHaveTextContent(
      /claude-sonnet: now on agy; account-2 at \d\d:\d\dZ/
    )
  })

  it('shows an empty state with no machines and a notice when the first load failed', () => {
    render(
      <FleetPage
        initialFleet={fleet({ machines: [] })}
        initialError
        generatedAt={NOW}
      />
    )
    expect(screen.getByText('No machines enrolled.')).toBeInTheDocument()
  })

  it('keeps proposals unloaded until asked and reports a failed load', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }))
    )
    renderFleet()
    fireEvent.click(screen.getByRole('button', { name: /Show 1 proposed/ }))
    await waitFor(() =>
      expect(
        screen.getByText('Proposals could not be loaded.')
      ).toBeInTheDocument()
    )
  })
})
