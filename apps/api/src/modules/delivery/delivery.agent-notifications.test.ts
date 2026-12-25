import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma, automation, sessions } = vi.hoisted(() => ({
  prisma: {
    run: { findFirst: vi.fn(), findMany: vi.fn() },
    issueEvent: { findFirst: vi.fn() },
    tenant: { findMany: vi.fn() },
  },
  automation: {
    createNotificationRecord: vi.fn(),
    completeNotifications: vi.fn(),
  },
  sessions: { listActiveAgentSessions: vi.fn() },
}))

vi.mock('../../db/index.js', () => ({ prisma }))
vi.mock('../automation/index.js', () => automation)
vi.mock('../agent-sessions/agent-session.service.js', () => sessions)

const notifier = await import('./delivery.agent-notifications.js')

const NOW = 1_800_000_000

function run(overrides: Record<string, unknown> = {}) {
  return {
    id: 'run_1',
    status: 'implementing',
    completedAt: null,
    createdByUserId: 'usr_1',
    issue: { id: 'iss_1', identifier: 'PROJ-1', title: 'Ship' },
    executions: [{ id: 'agex_1', status: 'running' }],
    decisions: [],
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  prisma.run.findFirst.mockResolvedValue(run())
  prisma.run.findMany.mockResolvedValue([])
  prisma.issueEvent.findFirst.mockResolvedValue(null)
  prisma.tenant.findMany.mockResolvedValue([])
  sessions.listActiveAgentSessions.mockResolvedValue([{ id: 'agex_1' }])
  automation.createNotificationRecord.mockResolvedValue({ id: 'ntf_1' })
  automation.completeNotifications.mockResolvedValue(0)
})

describe('reconcileAgentNotifications', () => {
  it('notifies the Run creator once a running Execution has gone stale', async () => {
    sessions.listActiveAgentSessions.mockResolvedValue([])

    const kind = await notifier.reconcileAgentNotifications('ten_1', 'run_1', {
      now: NOW,
    })

    expect(kind).toBe('agent.stale')
    expect(automation.createNotificationRecord).toHaveBeenCalledTimes(1)
    expect(automation.createNotificationRecord).toHaveBeenCalledWith('ten_1', {
      userId: 'usr_1',
      kind: 'agent.stale',
      title: 'PROJ-1: An agent stopped responding',
      subjectType: 'run',
      subjectId: 'run_1',
      dedupeKey: 'run:run_1:agent.stale:agex_1',
      actorType: 'agent',
      actorId: 'agex_1',
      groupKey: 'run:run_1',
    })
  })

  it('says nothing while the agent is running with fresh presence', async () => {
    const kind = await notifier.reconcileAgentNotifications('ten_1', 'run_1', {
      now: NOW,
    })

    expect(kind).toBeNull()
    expect(automation.createNotificationRecord).not.toHaveBeenCalled()
  })

  it.each(['failed', 'killed', 'interrupted', 'quota-exhausted'])(
    'notifies once when the latest Execution is %s',
    async (status) => {
      prisma.run.findFirst.mockResolvedValue(
        run({ executions: [{ id: 'agex_1', status }] })
      )

      const kind = await notifier.reconcileAgentNotifications('ten_1', 'run_1', {
        now: NOW,
      })

      expect(kind).toBe('agent.failed')
      expect(
        automation.createNotificationRecord.mock.calls[0]![1].dedupeKey
      ).toBe('run:run_1:agent.failed:agex_1')
    }
  )

  it('notifies for an open Decision, keyed by that Decision', async () => {
    prisma.run.findFirst.mockResolvedValue(run({ decisions: [{ id: 'dec_7' }] }))

    const kind = await notifier.reconcileAgentNotifications('ten_1', 'run_1', {
      now: NOW,
    })

    expect(kind).toBe('agent.needs-approval')
    expect(
      automation.createNotificationRecord.mock.calls[0]![1].dedupeKey
    ).toBe('run:run_1:agent.needs-approval:dec_7')
  })

  it('notifies for review when the agent closed the Issue on a recently completed Run', async () => {
    prisma.run.findFirst.mockResolvedValue(
      run({
        status: 'completed',
        completedAt: BigInt(NOW - 3600),
        executions: [{ id: 'agex_1', status: 'completed' }],
      })
    )
    prisma.issueEvent.findFirst.mockResolvedValue({ actorType: 'agent' })

    const kind = await notifier.reconcileAgentNotifications('ten_1', 'run_1', {
      now: NOW,
    })

    expect(kind).toBe('agent.ready-for-review')
  })

  it('does not notify for review when a person closed the Issue', async () => {
    prisma.run.findFirst.mockResolvedValue(
      run({
        status: 'completed',
        completedAt: BigInt(NOW - 3600),
        executions: [{ id: 'agex_1', status: 'completed' }],
      })
    )
    prisma.issueEvent.findFirst.mockResolvedValue({ actorType: 'user' })

    expect(
      await notifier.reconcileAgentNotifications('ten_1', 'run_1', { now: NOW })
    ).toBeNull()
  })

  it('sends the same dedupe key on a retry, so the Inbox keeps one item', async () => {
    prisma.run.findFirst.mockResolvedValue(
      run({ executions: [{ id: 'agex_1', status: 'failed' }] })
    )

    await notifier.reconcileAgentNotifications('ten_1', 'run_1', { now: NOW })
    await notifier.reconcileAgentNotifications('ten_1', 'run_1', { now: NOW })

    const keys = automation.createNotificationRecord.mock.calls.map(
      (call) => call[1].dedupeKey
    )
    expect(keys).toEqual([
      'run:run_1:agent.failed:agex_1',
      'run:run_1:agent.failed:agex_1',
    ])
  })

  it('marks needs-action items done once the Run has moved on, and leaves failed ones', async () => {
    await notifier.reconcileAgentNotifications('ten_1', 'run_1', { now: NOW })

    expect(automation.completeNotifications.mock.calls).toEqual([
      ['ten_1', 'run:run_1:agent.needs-input:', ['agent.needs-input']],
      ['ten_1', 'run:run_1:agent.needs-approval:', ['agent.needs-approval']],
      ['ten_1', 'run:run_1:agent.stale:', ['agent.stale']],
    ])
  })

  it('keeps the item of the current state and clears the others', async () => {
    prisma.run.findFirst.mockResolvedValue(run({ decisions: [{ id: 'dec_7' }] }))

    await notifier.reconcileAgentNotifications('ten_1', 'run_1', { now: NOW })

    expect(
      automation.completeNotifications.mock.calls.map((call) => call[1])
    ).toEqual(['run:run_1:agent.needs-input:', 'run:run_1:agent.stale:'])
  })

  it('does nothing for a Run nobody created', async () => {
    prisma.run.findFirst.mockResolvedValue(run({ createdByUserId: null }))

    expect(
      await notifier.reconcileAgentNotifications('ten_1', 'run_1', { now: NOW })
    ).toBeNull()
    expect(automation.createNotificationRecord).not.toHaveBeenCalled()
  })

  it('never throws: an Inbox failure must not fail the delivery write', async () => {
    prisma.run.findFirst.mockRejectedValue(new Error('down'))

    await expect(
      notifier.reconcileAgentNotifications('ten_1', 'run_1')
    ).resolves.toBeNull()
  })
})

describe('sweepAgentNotifications', () => {
  it('reconciles every live Run with the presence set loaded once', async () => {
    prisma.run.findMany.mockResolvedValue([{ id: 'run_1' }, { id: 'run_2' }])
    prisma.run.findFirst.mockImplementation(async ({ where }) =>
      run({ id: where.id, executions: [{ id: `ex_${where.id}`, status: 'running' }] })
    )
    sessions.listActiveAgentSessions.mockResolvedValue([])

    const emitted = await notifier.sweepAgentNotifications('ten_1', NOW)

    expect(emitted).toBe(2)
    expect(sessions.listActiveAgentSessions).toHaveBeenCalledTimes(1)
    expect(
      automation.createNotificationRecord.mock.calls.map((call) => call[1].kind)
    ).toEqual(['agent.stale', 'agent.stale'])
  })

  it('writes under the same key when it runs again, so no one is told twice', async () => {
    prisma.run.findMany.mockResolvedValue([{ id: 'run_1' }])
    sessions.listActiveAgentSessions.mockResolvedValue([])

    await notifier.sweepAgentNotifications('ten_1', NOW)
    await notifier.sweepAgentNotifications('ten_1', NOW + 60)

    const keys = automation.createNotificationRecord.mock.calls.map(
      (call) => call[1].dedupeKey
    )
    expect(keys).toEqual([
      'run:run_1:agent.stale:agex_1',
      'run:run_1:agent.stale:agex_1',
    ])
  })

  it('skips the presence lookup when no Run is live', async () => {
    expect(await notifier.sweepAgentNotifications('ten_1', NOW)).toBe(0)
    expect(sessions.listActiveAgentSessions).not.toHaveBeenCalled()
  })

  it('sweeps every tenant', async () => {
    prisma.tenant.findMany.mockResolvedValue([{ id: 'ten_1' }, { id: 'ten_2' }])

    await notifier.sweepAllAgentNotifications(NOW)

    expect(prisma.run.findMany.mock.calls.map((call) => call[0].where.tenantId)).toEqual(
      ['ten_1', 'ten_2']
    )
  })
})
