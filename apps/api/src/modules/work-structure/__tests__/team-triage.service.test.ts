import { beforeEach, describe, expect, it, vi } from 'vitest'

const repo = vi.hoisted(() => ({
  getTeamTriageConfig: vi.fn(),
  upsertEntry: vi.fn(),
  listEntries: vi.fn(),
  countEntries: vi.fn(),
  findOpenEntry: vi.fn(),
  findEntryByIssue: vi.fn(),
  resolveEntry: vi.fn(),
  snoozeEntry: vi.fn(),
  findDueSnoozes: vi.fn(),
  claimWake: vi.fn(),
  listAcceptStates: vi.fn(),
}))
const issues = vi.hoisted(() => ({
  resolveIssue: vi.fn(),
  update: vi.fn(),
  markDuplicate: vi.fn(),
}))
const comments = vi.hoisted(() => ({ create: vi.fn() }))
const automation = vi.hoisted(() => ({
  filterEnabledRecipients: vi.fn(),
  createNotificationRecord: vi.fn(),
}))
vi.mock('../team-triage.repository.js', () => repo)
vi.mock('../../issues/index.js', () => issues)
vi.mock('../../comments/index.js', () => comments)
vi.mock('../../automation/index.js', () => automation)
import {
  acceptTriage,
  countTriage,
  declineTriage,
  duplicateTriage,
  listTriage,
  recordTriageEntry,
  resolveTriageOwner,
  snoozeTriage,
  wakeSnoozedTriage,
} from '../team-triage.service.js'

const ctx = {
  organizationId: 'org',
  tenantId: 'tenant',
  teamId: 'team',
  userId: 'user1',
  membershipId: 'm1',
}
const issue = { id: 'iss_1', deletedAt: null, identifier: 'T-1', title: 'Bug' }
const states = [
  { key: 'backlog', category: 'backlog', isDefault: false },
  { key: 'todo', category: 'unstarted', isDefault: true },
  { key: 'canceled', category: 'canceled', isDefault: false },
]
const week = 7 * 24 * 3600

beforeEach(() => {
  vi.resetAllMocks()
  repo.getTeamTriageConfig.mockResolvedValue({
    triageEnabled: true,
    triageOwnerUserId: null,
    triageRotationUserIds: [],
  })
  repo.findOpenEntry.mockResolvedValue({ issueId: 'iss_1' })
  repo.listAcceptStates.mockResolvedValue(states)
  issues.resolveIssue.mockResolvedValue(issue)
  issues.update.mockResolvedValue({ data: { id: 'iss_1' }, error: null })
  automation.filterEnabledRecipients.mockImplementation(
    async (_t: string, _k: string, ids: string[]) => ids
  )
})

describe('triage owner', () => {
  it('uses the single owner, or rotates by epoch week', () => {
    expect(
      resolveTriageOwner(
        { triageOwnerUserId: 'a', triageRotationUserIds: [] },
        1n
      )
    ).toBe('a')
    const team = {
      triageOwnerUserId: 'a',
      triageRotationUserIds: ['x', 'y', 'z'],
    }
    expect(resolveTriageOwner(team, BigInt(week * 3))).toBe('x')
    expect(resolveTriageOwner(team, BigInt(week * 4 + 5))).toBe('y')
    expect(resolveTriageOwner(team, BigInt(week * 5))).toBe('z')
    expect(
      resolveTriageOwner(
        { triageOwnerUserId: null, triageRotationUserIds: [] },
        1n
      )
    ).toBeNull()
  })

  it('notifies the owner once per item with a dedupe key and respects preferences', async () => {
    repo.getTeamTriageConfig.mockResolvedValue({
      triageEnabled: true,
      triageOwnerUserId: 'owner',
      triageRotationUserIds: [],
    })
    await recordTriageEntry({
      tenantId: 'tenant',
      teamId: 'team',
      source: 'integration',
      issue,
      now: 10n,
    })
    expect(repo.upsertEntry).toHaveBeenCalledWith(
      expect.objectContaining({ issueId: 'iss_1', source: 'integration' })
    )
    expect(automation.filterEnabledRecipients).toHaveBeenCalledWith(
      'tenant',
      'triage',
      ['owner']
    )
    expect(automation.createNotificationRecord).toHaveBeenCalledWith(
      'tenant',
      expect.objectContaining({
        userId: 'owner',
        kind: 'triage',
        dedupeKey: 'triage-entry:iss_1:owner',
        preferenceChecked: true,
      })
    )
    automation.createNotificationRecord.mockClear()
    automation.filterEnabledRecipients.mockResolvedValue([])
    await recordTriageEntry({
      tenantId: 'tenant',
      teamId: 'team',
      source: 'import',
      issue,
      now: 10n,
    })
    expect(automation.createNotificationRecord).not.toHaveBeenCalled()
  })

  it('does not notify when the Team has no owner', async () => {
    await recordTriageEntry({
      tenantId: 'tenant',
      teamId: 'team',
      source: 'api',
      issue,
      now: 10n,
    })
    expect(automation.createNotificationRecord).not.toHaveBeenCalled()
  })
})

describe('triage list and count', () => {
  it('serializes items and rejects Teams without triage', async () => {
    repo.listEntries.mockResolvedValue([
      {
        issueId: 'iss_1',
        teamId: 'team',
        source: 'mcp',
        enteredAt: 5n,
        snoozedUntil: null,
        issue: {
          identifier: 'T-1',
          title: 'Bug',
          summary: null,
          priority: 'none',
          creatorUserId: null,
          assigneeUserId: null,
          projectId: null,
        },
      },
    ])
    repo.countEntries.mockResolvedValue(3)
    const listed = await listTriage(ctx, 1, 100n)
    expect(repo.listEntries).toHaveBeenCalledWith('tenant', 'team', 100n, 1)
    expect(listed.data).toMatchObject({
      count: 3,
      hasMore: true,
      items: [{ issueId: 'iss_1', enteredAt: 5, source: 'mcp' }],
    })
    repo.getTeamTriageConfig.mockResolvedValue({ triageEnabled: false })
    expect((await listTriage(ctx)).error?.code).toBe('projects/invalid-request')
    expect((await countTriage(ctx)).data).toEqual({ count: 0 })
  })
})

describe('triage actions', () => {
  it('accepts into the Team default state with assignee, project and cycle', async () => {
    const result = await acceptTriage(ctx, 'T-1', {
      assigneeUserId: 'u2',
      projectId: 'prj',
      cycleId: 'cyc',
    })
    expect(result.error).toBeNull()
    expect(issues.update).toHaveBeenCalledWith(
      'org',
      'iss_1',
      {
        status: 'todo',
        assigneeUserId: 'u2',
        projectId: 'prj',
        cycleId: 'cyc',
      },
      expect.objectContaining({
        actor: { type: 'user', id: 'user1' },
        membershipId: 'm1',
      })
    )
    expect(repo.resolveEntry).toHaveBeenCalledWith(
      'iss_1',
      'accepted',
      expect.any(BigInt)
    )
  })

  it('answers not-found for an Issue that is not in the open inbox', async () => {
    repo.findOpenEntry.mockResolvedValue(null)
    expect((await acceptTriage(ctx, 'T-1', {})).error?.code).toBe(
      'projects/issue-not-found'
    )
    expect(issues.update).not.toHaveBeenCalled()
  })

  it('declines with a comment first, then cancels', async () => {
    comments.create.mockResolvedValue({ data: { id: 'c' }, error: null })
    const result = await declineTriage(ctx, 'T-1', { reason: 'Out of scope' })
    expect(result.error).toBeNull()
    expect(comments.create).toHaveBeenCalledWith(
      'org',
      'iss_1',
      { body: 'Out of scope', authorUserId: 'user1' },
      { type: 'user', id: 'user1' }
    )
    expect(issues.update).toHaveBeenCalledWith(
      'org',
      'iss_1',
      { status: 'canceled' },
      expect.anything()
    )
    expect(repo.resolveEntry).toHaveBeenCalledWith(
      'iss_1',
      'declined',
      expect.any(BigInt)
    )
  })

  it('does not cancel when the reason comment fails', async () => {
    comments.create.mockResolvedValue({
      data: null,
      error: { code: 'projects/invalid-request' },
    })
    const result = await declineTriage(ctx, 'T-1', { reason: 'x' })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(issues.update).not.toHaveBeenCalled()
    expect(repo.resolveEntry).not.toHaveBeenCalled()
  })

  it('marks a duplicate through the existing duplicate service', async () => {
    issues.markDuplicate.mockResolvedValue({
      data: { statusChanged: true },
      error: null,
    })
    const result = await duplicateTriage(ctx, 'T-1', {
      canonicalIssueRef: 'T-9',
    })
    expect(result.error).toBeNull()
    expect(issues.markDuplicate).toHaveBeenCalledWith(
      'org',
      'iss_1',
      { canonicalIssueRef: 'T-9' },
      { type: 'user', id: 'user1' }
    )
    expect(repo.resolveEntry).toHaveBeenCalledWith(
      'iss_1',
      'duplicate',
      expect.any(BigInt)
    )
    issues.markDuplicate.mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-self-link' },
    })
    repo.resolveEntry.mockClear()
    await duplicateTriage(ctx, 'T-1', { canonicalIssueRef: 'T-1' })
    expect(repo.resolveEntry).not.toHaveBeenCalled()
  })

  it('snoozes only until a future time', async () => {
    expect(
      (await snoozeTriage(ctx, 'T-1', { until: 50 }, 100n)).error?.code
    ).toBe('projects/invalid-request')
    const result = await snoozeTriage(ctx, 'T-1', { until: 500 }, 100n)
    expect(result.data).toEqual({ issueId: 'iss_1', snoozedUntil: 500 })
    expect(repo.snoozeEntry).toHaveBeenCalledWith('iss_1', 500n, 'user1')
  })
})

describe('snooze wake-up', () => {
  const due = (id: string, by: string | null) => ({
    issueId: id,
    tenantId: 'tenant',
    teamId: 'team',
    snoozedUntil: 90n,
    snoozedByUserId: by,
    issue: { identifier: 'T-1', title: 'Bug' },
  })

  it('wakes each due item once and notifies the snoozer', async () => {
    repo.findDueSnoozes.mockResolvedValue([
      due('iss_1', 'user1'),
      due('iss_2', 'user1'),
    ])
    repo.claimWake.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const result = await wakeSnoozedTriage(100n)
    expect(result).toEqual({ due: 2, woken: 1 })
    expect(automation.createNotificationRecord).toHaveBeenCalledTimes(1)
    expect(automation.createNotificationRecord).toHaveBeenCalledWith(
      'tenant',
      expect.objectContaining({
        userId: 'user1',
        kind: 'triage',
        dedupeKey: 'triage-wake:iss_1:90:user1',
      })
    )
  })

  it('falls back to the triage owner and keeps going when a notification fails', async () => {
    repo.getTeamTriageConfig.mockResolvedValue({
      triageEnabled: true,
      triageOwnerUserId: 'owner',
      triageRotationUserIds: [],
    })
    repo.findDueSnoozes.mockResolvedValue([
      due('iss_1', null),
      due('iss_2', null),
    ])
    repo.claimWake.mockResolvedValue(true)
    automation.createNotificationRecord.mockRejectedValueOnce(new Error('down'))
    const result = await wakeSnoozedTriage(100n)
    expect(result.woken).toBe(2)
    expect(automation.createNotificationRecord).toHaveBeenLastCalledWith(
      'tenant',
      expect.objectContaining({ userId: 'owner' })
    )
  })
})
