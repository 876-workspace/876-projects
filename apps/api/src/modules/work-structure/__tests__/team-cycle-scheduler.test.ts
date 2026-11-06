import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    teamCycleSettings: { findUnique: vi.fn() },
    cycle: { findMany: vi.fn(), aggregate: vi.fn(), create: vi.fn(), update: vi.fn() },
    issue: { findMany: vi.fn() },
    workflowState: { findUnique: vi.fn() },
  }
  return { tx, issueRepo: { retrieveIssueForUpdate: vi.fn(), updateIssue: vi.fn(), createEvent: vi.fn() } }
})
vi.mock('../../../db/index.js', () => ({ prisma: { $transaction: (fn: (tx: typeof mocks.tx) => unknown) => fn(mocks.tx) } }))
vi.mock('../../issues/index.js', () => ({ createIssueTransaction: () => mocks.issueRepo }))
import { scheduleTeamCycles } from '../team-cycle-scheduler.repository.js'

describe('Team cycle scheduler', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.tx.teamCycleSettings.findUnique.mockResolvedValue({ enabled: true, timezone: 'UTC', startWeekday: 1, durationWeeks: 1, cooldownWeeks: 0, upcomingCount: 1, rollover: true, autoAddActiveIssues: false })
    mocks.tx.cycle.aggregate.mockResolvedValue({ _max: { number: 1 } })
    mocks.tx.workflowState.findUnique.mockResolvedValue({ category: 'started' })
    mocks.tx.cycle.create.mockImplementation(async ({ data }) => ({ ...data, completedAt: null }))
  })

  it('creates the next cycle, rolls unfinished Issues once and records the end snapshot', async () => {
    const start = BigInt(Date.parse('2026-11-02T00:00:00Z') / 1000)
    const end = start + 604800n
    const cycle = { id: 'cyc_old', startsAt: start, endsAt: end, completedAt: null, number: 1 }
    mocks.tx.cycle.findMany.mockResolvedValue([cycle])
    mocks.tx.issue.findMany.mockResolvedValue([{ id: 'iss_open', estimate: 3, workflowState: { category: 'started' } }, { id: 'iss_done', estimate: 5, workflowState: { category: 'completed' } }])
    mocks.issueRepo.retrieveIssueForUpdate.mockResolvedValue({ id: 'iss_open', teamId: 'team_1', cycleId: 'cyc_old', workflowStateId: 'state_1' })
    await scheduleTeamCycles('tenant_1', 'team_1', end)
    const created = mocks.tx.cycle.create.mock.calls[0][0].data
    expect(created.startsAt).toBe(end)
    expect(mocks.issueRepo.updateIssue).toHaveBeenCalledWith('iss_open', expect.objectContaining({ cycleId: created.id }))
    expect(mocks.tx.cycle.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ endSnapshot: expect.objectContaining({ completed: ['iss_done'], carriedOver: ['iss_open'] }) }) }))
    mocks.tx.cycle.findMany.mockResolvedValue([{ ...cycle, completedAt: end }, { ...created, completedAt: null }])
    mocks.tx.cycle.aggregate.mockResolvedValue({ _max: { number: 2 } })
    mocks.tx.cycle.create.mockClear()
    mocks.issueRepo.updateIssue.mockClear()
    mocks.tx.cycle.update.mockClear()
    await scheduleTeamCycles('tenant_1', 'team_1', end)
    expect(mocks.issueRepo.updateIssue).not.toHaveBeenCalled()
    expect(mocks.tx.cycle.update).not.toHaveBeenCalled()
  })

  it('adds unassigned started Issues to the active cycle only when enabled', async () => {
    const now = BigInt(Date.parse('2026-11-03T00:00:00Z') / 1000)
    mocks.tx.teamCycleSettings.findUnique.mockResolvedValue({ enabled: true, timezone: 'UTC', startWeekday: 1, durationWeeks: 1, cooldownWeeks: 0, upcomingCount: 1, rollover: true, autoAddActiveIssues: true })
    mocks.tx.cycle.findMany.mockResolvedValue([{ id: 'cyc_active', startsAt: now - 86400n, endsAt: now + 518400n, completedAt: null }, { id: 'cyc_next', startsAt: now + 518400n, endsAt: now + 1123200n, completedAt: null }])
    mocks.tx.issue.findMany.mockResolvedValue([{ id: 'iss_active' }])
    mocks.issueRepo.retrieveIssueForUpdate.mockResolvedValue({ id: 'iss_active', teamId: 'team_1', cycleId: null, workflowStateId: 'state_1' })
    await scheduleTeamCycles('tenant_1', 'team_1', now)
    expect(mocks.issueRepo.updateIssue).toHaveBeenCalledWith('iss_active', expect.objectContaining({ cycleId: 'cyc_active' }))
    mocks.tx.teamCycleSettings.findUnique.mockResolvedValue({ enabled: false })
    mocks.issueRepo.updateIssue.mockClear()
    await scheduleTeamCycles('tenant_1', 'team_1', now)
    expect(mocks.issueRepo.updateIssue).not.toHaveBeenCalled()
  })

  it('records scope without moving Issues when rollover is disabled', async () => {
    const now = BigInt(Date.parse('2026-11-09T00:00:00Z') / 1000)
    mocks.tx.teamCycleSettings.findUnique.mockResolvedValue({ enabled: true, timezone: 'UTC', startWeekday: 1, durationWeeks: 1, cooldownWeeks: 0, upcomingCount: 1, rollover: false, autoAddActiveIssues: false })
    mocks.tx.cycle.findMany.mockResolvedValue([{ id: 'cyc_old', startsAt: now - 604800n, endsAt: now, completedAt: null }, { id: 'cyc_next', startsAt: now + 604800n, endsAt: now + 1209600n, completedAt: null }])
    mocks.tx.issue.findMany.mockResolvedValue([{ id: 'iss_open', estimate: 3, workflowState: { category: 'started' } }])
    await scheduleTeamCycles('tenant_1', 'team_1', now)
    expect(mocks.issueRepo.updateIssue).not.toHaveBeenCalled()
    expect(mocks.tx.cycle.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ endSnapshot: expect.objectContaining({ carriedOver: [] }) }) }))
  })
})
