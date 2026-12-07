import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExecutionBoard, ExecutionRequest } from '@876/projects/contracts'
import { FleetPage } from './fleet-page'
import { QueuePage } from './queue-page'
import { UsagePage } from './usage-page'
import { NOW, account, fleet, machine, reading } from './fleet-fixtures'

vi.mock('next/navigation', () => ({ usePathname: () => '/fleet' }))

afterEach(() => cleanup())

const request = (extra: Partial<ExecutionRequest> = {}): ExecutionRequest => ({
  id: 'r1',
  key: 'k1',
  state: 'running',
  reasonCode: null,
  reasonDetail: null,
  machineId: 'machine_1',
  orchestratorId: 'orch_1',
  runId: 'run_1',
  issueId: 'iss_1',
  issueIdentifier: 'PROJ-1',
  memoryMb: 2048,
  accountRef: null,
  ageSeconds: 120,
  expiresAt: null,
  leaseId: null,
  attemptNumber: 1,
  ...extra,
})
const board = (requests: ExecutionRequest[]): ExecutionBoard => ({
  machines: [
    { machineId: 'machine_1', label: 'worker-1', online: true, requests },
  ],
})

describe('Fleet overview', () => {
  it('shows each machine state, running workers with Issue and orchestrator, and reserved memory', () => {
    render(
      <FleetPage
        initialFleet={fleet({ machines: [machine()] })}
        initialBoard={board([
          request(),
          request({
            id: 'r2',
            state: 'queued',
            reasonCode: 'MACHINE_AT_CAPACITY',
            issueIdentifier: 'PROJ-2',
          }),
        ])}
        generatedAt={NOW}
      />
    )
    const card = screen.getByTestId('machine-card')
    expect(card).toHaveAttribute('data-state', 'at-capacity')
    expect(within(card).getByText('At capacity')).toBeInTheDocument()
    const worker = within(card).getByTestId('machine-worker')
    expect(worker).toHaveTextContent('PROJ-1')
    expect(worker).toHaveTextContent('Orchestrator orch_1')
    const load = within(card).getByLabelText('Load on worker-1')
    expect(load).toHaveTextContent('Running1')
    expect(load).toHaveTextContent('Waiting1')
    expect(load).toHaveTextContent('Reserved2.0 GB')
  })
  it('shows the Machines KPI strip, daily wait trend, ranked workers tile, and state filter chips', () => {
    const { container } = render(
      <FleetPage
        initialFleet={fleet({
          machines: [
            machine({
              id: 'm1',
              label: 'worker-1',
              heavyStats: {
                sinceDays: 7,
                computedAt: NOW - 60,
                keys: [],
                cannotFit: [],
                daily: [
                  { date: '2026-11-13', waitMinutes: 2 },
                  { date: '2026-11-14', waitMinutes: 5 },
                ],
                totals: { waitMinutes: 7 },
              },
            }),
            machine({ id: 'm2', label: 'old-box', online: false }),
          ],
        })}
        initialBoard={{
          machines: [
            {
              machineId: 'm1',
              label: 'worker-1',
              online: true,
              requests: [request({ machineId: 'm1' })],
            },
          ],
        }}
        generatedAt={NOW}
      />
    )

    const kpis = screen.getByRole('region', { name: 'Fleet machine summary' })
    expect(within(kpis).getByText('1 / 2')).toBeInTheDocument()
    expect(
      container.querySelector('[data-slot="hatch-columns"]')
    ).toBeInTheDocument()
    const ranked = screen.getByRole('region', {
      name: 'Workers and load by machine',
    })
    expect(within(ranked).getByText('worker-1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    fireEvent.change(screen.getByLabelText('State'), {
      target: { value: 'offline' },
    })
    expect(screen.getAllByTestId('machine-card')).toHaveLength(1)
    expect(screen.getByLabelText('Remove state filter')).toBeInTheDocument()
  })
})

describe('Usage page', () => {
  it('shows each account once under its provider with plan, price, machine chips, bucket notes, history and footer', () => {
    const { container } = render(
      <UsagePage
        generatedAt={NOW}
        initialFleet={fleet({
          machines: [
            machine({ id: 'machine_1', label: 'worker-1' }),
            machine({ id: 'machine_2', label: 'foxy-boxy' }),
          ],
          accounts: [
            account({
              accountRef: 'a',
              label: 'account-2',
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
              machines: ['machine_1', 'machine_2'],
              collector: { machineId: 'machine_1', expiresAt: NOW + 300 },
              windows: [
                reading({
                  accountRef: 'a',
                  usedPercent: 25,
                  resetsAt: NOW + 7200,
                }),
                reading({
                  accountRef: 'a',
                  windowKind: 'weekly',
                  windowMinutes: 10080,
                  usedPercent: null,
                }),
              ],
              history: [
                {
                  harnessKey: 'claude',
                  bucket: 'subscription',
                  windowKind: 'five_hour',
                  scopeModel: null,
                  points: [
                    [NOW - 900, 10],
                    [NOW - 100, 25],
                  ],
                },
              ],
            }),
            account({
              accountRef: 'b',
              label: 'agy-3',
              providerKey: 'google',
              planLabel: 'Free tier',
              machines: [],
            }),
          ],
        })}
      />
    )
    expect(
      screen.getByRole('region', { name: 'Fleet usage summary' })
    ).toBeInTheDocument()
    expect(
      container.querySelector('[data-slot="hatch-columns"]')
    ).toBeInTheDocument()
    const [first, second] = screen.getAllByRole('article')
    expect(first).toHaveTextContent('account-2')
    const planLink = within(first!).getByRole('link', { name: 'Claude Ultra' })
    expect(planLink).toHaveAttribute(
      'href',
      '/runs/ai-catalog/plans#claude-ultra'
    )
    expect(planLink.className).not.toContain('truncate')
    expect(within(first!).getByTestId('account-plan-price')).toHaveTextContent(
      '$200/mo'
    )
    const chips = within(first!).getAllByTestId('account-machine-chip')
    expect(chips.map((chip) => chip.textContent)).toEqual([
      'worker-1',
      'foxy-boxy',
    ])
    expect(within(first!).queryByTestId('status-chip')).toBeNull()
    expect(within(first!).getByTestId('account-footer')).toHaveTextContent(
      'read by worker-1 1m ago'
    )
    const windows = within(first!).getAllByTestId('usage-window')
    expect(windows[0]).toHaveTextContent('75% left')
    expect(windows[0]).toHaveTextContent('Resets in 2h')
    expect(
      within(windows[0]!).getByRole('img', { name: '5-hour change history' })
    ).toBeInTheDocument()
    expect(within(windows[0]!).queryByTestId('window-bucket-note')).toBeNull()
    // No percent reported: nothing is invented, and no line is drawn; weekly bucket note still explains the bar.
    expect(windows[1]).toHaveTextContent('Weekly · no reading yet')
    expect(
      within(windows[1]!).getByTestId('window-bucket-note')
    ).toHaveTextContent(
      '10x Pro usage every week*; No 5-hour limit for verified accounts'
    )
    expect(within(windows[1]!).queryByRole('img')).toBeNull()
    expect(second).toHaveTextContent('agy-3')
    expect(within(second!).getByTestId('account-plan')).toHaveTextContent(
      'Free tier'
    )
    expect(within(second!).getByTestId('account-machines')).toHaveTextContent(
      'Not signed in on any machine'
    )
    expect(second).toHaveTextContent('No reading yet')
    expect(within(second!).getByTestId('account-footer')).toHaveTextContent(
      'no machine is reading it'
    )
    for (const text of ['No percent', 'No changes recorded', 'No reset known'])
      expect(container).not.toHaveTextContent(text)
    expect(
      screen.getByRole('heading', { name: 'Anthropic' })
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Google' })).toBeInTheDocument()
    expect(screen.getAllByRole('region', { name: /Provider/ })).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    fireEvent.change(screen.getByLabelText('Provider'), {
      target: { value: 'google' },
    })
    expect(screen.getAllByRole('region', { name: /Provider/ })).toHaveLength(1)
    expect(screen.getByLabelText('Remove provider filter')).toBeInTheDocument()
  })

  it('shows Plan unknown when an account has neither a catalogue plan nor a plan label, and renders the weekly bucket note under a populated weekly bar', () => {
    render(
      <UsagePage
        generatedAt={NOW}
        initialFleet={fleet({
          machines: [machine()],
          accounts: [
            account({
              accountRef: 'a',
              label: 'claude-1',
              plan: {
                id: 'plan_claude_pro',
                key: 'claude-pro',
                name: 'Claude Pro',
                prices: [{ amount: '20', currency: 'USD', period: 'month' }],
                buckets: [
                  {
                    key: 'weekly',
                    windowMinutes: 10080,
                    notes:
                      'Weekly usage limit resets at a fixed time each week.',
                  },
                ],
              },
              windows: [
                reading({
                  accountRef: 'a',
                  windowKind: 'weekly',
                  windowMinutes: 10080,
                  usedPercent: 40,
                  resetsAt: NOW + 86_400,
                }),
              ],
            }),
            account({
              accountRef: 'b',
              label: 'mystery-acct',
              plan: null,
              planLabel: null,
            }),
          ],
        })}
      />
    )
    const [first, second] = screen.getAllByRole('article')
    expect(
      within(first!).getByRole('link', { name: 'Claude Pro' })
    ).toHaveAttribute('href', '/runs/ai-catalog/plans#claude-pro')
    expect(within(first!).getByTestId('account-plan-price')).toHaveTextContent(
      '$20/mo'
    )
    const weeklyRow = within(first!).getByTestId('usage-window')
    expect(weeklyRow).toHaveTextContent('60% left')
    expect(
      within(weeklyRow).getByTestId('window-bucket-note')
    ).toHaveTextContent('Weekly usage limit resets at a fixed time each week.')
    expect(within(second!).getByTestId('account-plan')).toHaveTextContent(
      'Plan unknown'
    )
  })

  it('chooses one status chip: out of quota before stale, none when fresh', () => {
    render(
      <UsagePage
        generatedAt={NOW}
        initialFleet={fleet({
          accounts: [
            account({
              accountRef: 'a',
              label: 'a-spent',
              status: 'exhausted',
              windows: [reading({ observedAt: NOW - 86_400 })],
            }),
            account({
              accountRef: 'b',
              label: 'b-old',
              windows: [reading({ observedAt: NOW - 86_400 })],
            }),
            account({
              accountRef: 'c',
              label: 'c-fresh',
              displayName: 'ra…@example.com',
              windows: [reading()],
            }),
          ],
        })}
      />
    )
    const [spent, old, fresh] = screen.getAllByRole('article')
    expect(within(spent!).getByTestId('status-chip')).toHaveTextContent(
      'Out of quota'
    )
    expect(within(old!).getByTestId('status-chip')).toHaveTextContent(
      'Stale 1d'
    )
    expect(within(fresh!).queryByTestId('status-chip')).toBeNull()
    expect(
      within(fresh!).getByRole('heading', { name: 'ra…@example.com' })
    ).toBeInTheDocument()
    expect(fresh).toHaveTextContent('c-fresh')
  })

  it('collapses disabled accounts into a group at the end of their provider', () => {
    render(
      <UsagePage
        generatedAt={NOW}
        initialFleet={fleet({
          accounts: [
            account({ accountRef: 'a', label: 'a-off', status: 'disabled' }),
            account({ accountRef: 'b', label: 'b-on' }),
          ],
        })}
      />
    )
    const paused = screen.getByTestId('paused-accounts')
    expect(paused).not.toHaveAttribute('open')
    expect(paused).toHaveTextContent('Paused accounts (1)')
    expect(paused).toHaveTextContent('a-off')
    expect(paused).not.toHaveTextContent('b-on')
    expect(screen.getAllByRole('article')[0]).toHaveTextContent('b-on')
  })

  it('says so when no account reports', () => {
    render(<UsagePage generatedAt={NOW} initialFleet={fleet()} />)
    expect(screen.getByText('No accounts reporting.')).toBeInTheDocument()
  })
})

describe('Queue page', () => {
  it('lists every request with its state and why it waits, running ones first', () => {
    render(
      <QueuePage
        generatedAt={NOW}
        initialBoard={board([
          request({
            id: 'w',
            state: 'blocked',
            reasonCode: 'ISSUE_CLAIMED',
            reasonDetail: 'held by run_9',
            issueIdentifier: 'PROJ-7',
          }),
          request(),
        ])}
      />
    )
    const rows = screen.getAllByTestId('queue-row')
    expect(rows[0]).toHaveTextContent('PROJ-1')
    expect(rows[0]).toHaveTextContent('Running')
    expect(rows[1]).toHaveTextContent('Blocked')
    expect(within(rows[1]!).getByTestId('queue-reason')).toHaveTextContent(
      'The Issue is claimed by another run: held by run_9'
    )
    expect(within(rows[0]!).queryByTestId('queue-reason')).toBeNull()
  })

  it('shows an empty state for an empty board', () => {
    render(<QueuePage generatedAt={NOW} initialBoard={{ machines: [] }} />)
    expect(screen.getByText('Nothing is queued.')).toBeInTheDocument()
  })

  it('renders machine rota lanes, current-time line, capacity bar, load tables, admission steps, and day/week switching', () => {
    render(
      <QueuePage
        generatedAt={NOW}
        initialBoard={{
          machines: [
            {
              machineId: 'machine_1',
              label: 'hz-main',
              online: true,
              requests: [
                request({
                  id: 'r1',
                  key: 'exec_run',
                  state: 'running',
                  accountRef: 'acct_1',
                  issueIdentifier: 'PROJ-242',
                }),
                request({
                  id: 'r2',
                  key: 'exec_q',
                  state: 'queued',
                  reasonCode: 'MACHINE_AT_CAPACITY',
                  accountRef: 'acct_1',
                  issueIdentifier: 'PROJ-243',
                  ageSeconds: 420,
                }),
              ],
            },
          ],
        }}
        initialFleet={fleet({
          machines: [machine({ id: 'machine_1', label: 'hz-main' })],
          accounts: [
            account({
              accountRef: 'acct_1',
              label: 'codex-main',
              tightestWindow: reading({
                usedPercent: 55,
                resetsAt: NOW + 3600,
              }),
            }),
          ],
        })}
        initialSessions={[
          {
            id: 'exec_done',
            rootId: 'exec_done',
            parentId: null,
            depth: 0,
            projectId: 'prj_1',
            issueId: 'iss_9',
            issueKey: 'PROJ-200',
            runId: 'run_9',
            goalId: null,
            title: 'Finished phase',
            stage: 'verifying',
            executionStatus: 'completed',
            state: 'ended',
            outcome: 'completed',
            summary: null,
            note: null,
            identity: {
              harness: { value: 'codex', source: 'observed' },
              harnessVersion: { value: null, source: null },
              model: { value: 'gpt-6.2-sol', source: 'observed' },
              reasoningEffort: { value: null, source: null },
              role: 'worker',
            },
            runtime: {
              provider: 'local',
              authority: 'projects',
              accessMode: null,
              machineId: 'machine_1',
            },
            taskCounts: { total: 1, done: 1 },
            currentTask: null,
            startedAt: new Date((NOW - 3600) * 1000).toISOString(),
            lastActivityAt: new Date((NOW - 1800) * 1000).toISOString(),
            endedAt: new Date((NOW - 1800) * 1000).toISOString(),
          },
        ]}
      />
    )

    expect(screen.getAllByTestId('rota-lane')).toHaveLength(1)
    expect(screen.getAllByTestId('rota-block')).toHaveLength(3)
    expect(screen.getByTestId('rota-now-line')).toBeInTheDocument()
    expect(screen.getByTestId('rota-capacity-bar')).toHaveTextContent('63%')
    expect(screen.getByTestId('rota-phone-list')).toHaveTextContent('hz-main')
    expect(screen.getAllByTestId('admission-step')).toHaveLength(3)

    // Switch Day -> Week timeline
    fireEvent.click(screen.getByRole('button', { name: 'Week' }))
    expect(screen.getByText(/Week \d+ · UTC/)).toBeInTheDocument()

    // Switch Load table By machine -> By account
    expect(screen.getAllByTestId('load-machine-row')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'By account' }))
    const accountRows = screen.getAllByTestId('load-account-row')
    expect(accountRows).toHaveLength(1)
    expect(accountRows[0]).toHaveTextContent('codex-main')
    expect(accountRows[0]).toHaveTextContent('55%')
  })
})
