import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  ExecutionBoard,
  ExecutionBoardRequest,
  ExecutionRequest,
} from '@876/projects/contracts'
import { FleetPage } from './fleet-page'
import { QueuePage } from './queue-page'
import { UsagePage } from './usage-page'
import { NOW, account, fleet, machine, reading } from './fleet-fixtures'

vi.mock('next/navigation', () => ({ usePathname: () => '/fleet' }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

type BoardRequest = ExecutionRequest & ExecutionBoardRequest
const request = (extra: Partial<BoardRequest> = {}): BoardRequest => ({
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
    expect(within(card).getByTestId('machine-reason')).not.toBeEmptyDOMElement()
    const worker = within(card).getByTestId('machine-worker')
    expect(worker).toHaveTextContent('PROJ-1')
    expect(worker).toHaveTextContent('Orchestrator orch_1')
    expect(within(card).getByTestId('machine-work')).toHaveTextContent(
      'Running 1 · Waiting 1 · Reserved 2.0 GB'
    )
  })

  it('shows Rex worker runtime, harness, model, block ref, age and memory in the worker row', () => {
    render(
      <FleetPage
        initialFleet={fleet({ machines: [machine()] })}
        initialBoard={board([
          request({
            key: 'agex_rex',
            executionId: 'agex_rex',
            harness: 'codex',
            model: 'gpt-6.2-sol',
            runtime: 'rex',
            blockRef: 'block:abcd-1234',
            memoryMb: 1500,
            ageSeconds: 125,
          }),
        ])}
        generatedAt={NOW}
      />
    )
    const worker = screen.getByTestId('machine-worker')
    expect(worker).toHaveTextContent('Orchestrator orch_1')
    expect(worker).toHaveTextContent('codex gpt-6.2-sol')
    expect(worker).toHaveTextContent('rex')
    expect(worker).toHaveTextContent('block:abcd-1234')
    expect(worker).toHaveTextContent('1.5 GB')
    expect(worker).toHaveTextContent('2m')
  })

  it('opens with one sentence on what needs you, and puts the machine that needs a look first', () => {
    render(
      <FleetPage
        initialFleet={fleet({
          machines: [
            machine({ id: 'm1', label: 'alpha' }),
            machine({ id: 'm2', label: 'old-box', online: false }),
          ],
        })}
        initialBoard={{
          machines: [
            {
              machineId: 'm1',
              label: 'alpha',
              online: true,
              requests: [
                request({ machineId: 'm1' }),
                request({
                  id: 'r2',
                  machineId: 'm1',
                  state: 'queued',
                  reasonCode: 'MACHINE_AT_CAPACITY',
                }),
              ],
            },
          ],
        }}
        generatedAt={NOW}
      />
    )
    expect(screen.getByTestId('machines-summary')).toHaveTextContent(
      /^1 of 2 machines online\. alpha needs attention: /
    )
    const cards = screen.getAllByTestId('machine-card')
    expect(cards.map((card) => card.getAttribute('data-state'))).toEqual([
      'at-capacity',
      'offline',
    ])
    // The KPI strip, charts and filter chips are gone.
    expect(
      screen.queryByRole('region', { name: 'Fleet machine summary' })
    ).toBeNull()
    expect(screen.queryByRole('button', { name: /Filter/ })).toBeNull()
  })

  it('keeps stuck agents apart from live ones and marks them ended only after a confirm', async () => {
    const fetchMock = vi.fn<
      (url: string, init?: RequestInit) => Promise<Response>
    >(async () =>
      Response.json({ data: { ended: 1 }, error: null }, { status: 200 })
    )
    vi.stubGlobal('fetch', fetchMock)
    render(
      <FleetPage
        initialFleet={fleet({
          machines: [
            machine({
              stuckAgents: [
                {
                  provenance: 'managed',
                  harness: 'claude',
                  accountRef: 'acct_1',
                  accountLabel: 'account-2',
                  model: 'claude-sonnet-5-5',
                  runId: 'run_1',
                  executionId: 'ex_2',
                  pid: null,
                  state: 'running',
                  linked: true,
                  protected: false,
                  startedAt: NOW - 9000,
                  cwd: null,
                  title: 'Fix login',
                  lastSeenAt: NOW - 7200,
                  attempts: 2,
                  executionIds: ['ex_2', 'ex_1'],
                },
              ],
            }),
          ],
        })}
        generatedAt={NOW}
      />
    )
    expect(screen.getByTestId('machines-summary')).toHaveTextContent(
      '1 stuck agent can be marked ended.'
    )
    const stuck = screen.getByTestId('stuck-agents')
    expect(stuck).toHaveTextContent('Fix login')
    fireEvent.click(
      within(stuck).getByRole('button', { name: 'Mark as ended' })
    )
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(
      within(stuck).getByRole('button', { name: 'Yes, mark ended' })
    )
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(fetchMock.mock.calls[0]![0]).toBe(
      '/api/delivery/fleet/machines/machine_1/stuck-agents'
    )
    await waitFor(() =>
      expect(within(stuck).getByRole('status')).toHaveTextContent(
        'Marked 1 agent ended.'
      )
    )
    expect(within(stuck).queryByTestId('machine-stuck-agent')).toBeNull()
  })
})

describe('Usage page', () => {
  it('says which harness is ready now, what needs you, and each account once under its provider', () => {
    render(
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
    const ready = screen.getAllByTestId('ready-now-line')
    expect(ready.map((line) => line.textContent)).toContain(
      'ClaudeReady on account-2'
    )

    const needs = screen.getAllByTestId('needs-you-item')
    expect(needs).toHaveLength(1)
    expect(needs[0]).toHaveTextContent('agy-3')
    expect(needs[0]).toHaveTextContent('Not signed in on any machine.')

    const [first, second] = screen.getAllByTestId('account-row')
    expect(within(first!).getByTestId('status-chip')).toHaveTextContent('Ready')
    expect(first).toHaveTextContent('updated 1 min ago')
    expect(first).toHaveTextContent('25% used')
    expect(first).not.toHaveAttribute('open')

    const article = within(first!).getByRole('article')
    const limits = within(article).getAllByTestId('usage-limit')
    expect(limits[0]).toHaveTextContent('25% used')
    expect(limits[0]).toHaveTextContent(/Resets /)
    expect(within(limits[0]!).getByTestId('limit-source')).toHaveTextContent(/Source: .+ · read 1 min ago/)
    expect(within(limits[0]!).queryByTestId('limit-status')).toBeNull()
    expect(limits[1]).toHaveTextContent('No percentage reported')
    expect(
      within(article).getByRole('link', { name: 'Claude Ultra' })
    ).toHaveAttribute('href', '/runs/ai-catalog/plans#claude-ultra')
    expect(within(article).getByTestId('account-plan-price')).toHaveTextContent(
      '$200/mo'
    )
    expect(
      within(article)
        .getAllByTestId('account-machine-chip')
        .map((chip) => chip.textContent)
    ).toEqual(['worker-1', 'foxy-boxy'])
    expect(within(article).getByTestId('account-footer')).toHaveTextContent(
      'Read by worker-1 · last reading 1 min ago'
    )
    expect(within(article).getByTestId('window-bucket-note')).toHaveTextContent(
      '10x Pro usage every week'
    )
    expect(
      within(article).getByRole('img', { name: /change history/ })
    ).toBeInTheDocument()

    expect(within(second!).getByTestId('status-chip')).toHaveTextContent(
      'No reading yet'
    )
    expect(within(second!).getByTestId('account-plan')).toHaveTextContent(
      'Free tier'
    )

    expect(screen.getAllByRole('region', { name: /^Provider / })).toHaveLength(
      2
    )
    fireEvent.click(screen.getByRole('button', { name: 'Google 1' }))
    expect(screen.getAllByRole('region', { name: /^Provider / })).toHaveLength(
      1
    )
  })

  it('never calls a spent limit available, and says when an account has not been read', () => {
    render(
      <UsagePage
        generatedAt={NOW}
        initialFleet={fleet({
          accounts: [
            account({
              accountRef: 'a',
              label: 'a-spent',
              windows: [
                reading({
                  accountRef: 'a',
                  usedPercent: 100,
                  state: 'exhausted',
                  resetsAt: NOW + 1800,
                }),
              ],
            }),
            account({
              accountRef: 'b',
              label: 'b-old',
              windows: [reading({ accountRef: 'b', observedAt: NOW - 86_400 })],
            }),
            account({
              accountRef: 'c',
              label: 'c-fresh',
              displayName: 'ra…@example.com',
              windows: [reading({ accountRef: 'c' })],
            }),
          ],
        })}
      />
    )
    const [spent, old, fresh] = screen.getAllByTestId('account-row')
    expect(within(spent!).getByTestId('status-chip')).toHaveTextContent(
      'Limit reached'
    )
    expect(spent).toHaveTextContent('opens in 30 min')
    expect(spent).toHaveTextContent('100% used')
    expect(spent).not.toHaveTextContent(/available|Ready/)
    expect(within(old!).getByTestId('status-chip')).toHaveTextContent(
      'Not read lately'
    )
    expect(old).toHaveTextContent('not read for 1 day')
    expect(within(fresh!).getByTestId('status-chip')).toHaveTextContent('Ready')
    expect(fresh).toHaveTextContent('ra…@example.com')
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
    expect(screen.getAllByTestId('account-row')[0]).toHaveTextContent('b-on')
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
