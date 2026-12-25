import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma } = vi.hoisted(() => ({
  prisma: {
    notification: {
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      upsert: vi.fn(),
      create: vi.fn(),
    },
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma }))

const repository = await import('../automation.repository.js')

beforeEach(() => {
  vi.resetAllMocks()
  prisma.notification.findMany.mockResolvedValue([])
  prisma.notification.updateMany.mockResolvedValue({ count: 3 })
  prisma.notification.update.mockResolvedValue({ id: 'ntf_1' })
})

describe('reading an Inbox state', () => {
  it('reads the Inbox as not done and not snoozed past now', async () => {
    await repository.listNotificationsForUser('ten_1', 'usr_1', { state: 'inbox' }, 100)

    expect(prisma.notification.findMany.mock.calls[0]![0]).toMatchObject({
      where: {
        tenantId: 'ten_1',
        userId: 'usr_1',
        archivedAt: null,
        OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: 100n } }],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 1000,
    })
  })

  it('reads Done as archived items and Snoozed as items hidden past now', async () => {
    await repository.listNotificationsForUser('ten_1', 'usr_1', { state: 'done' }, 100)
    await repository.listNotificationsForUser(
      'ten_1',
      'usr_1',
      { state: 'snoozed', reason: 'mention' },
      100
    )

    expect(prisma.notification.findMany.mock.calls[0]![0].where).toEqual({
      tenantId: 'ten_1',
      userId: 'usr_1',
      archivedAt: { not: null },
    })
    expect(prisma.notification.findMany.mock.calls[1]![0].where).toEqual({
      tenantId: 'ten_1',
      userId: 'usr_1',
      archivedAt: null,
      snoozedUntil: { gt: 100n },
      reason: 'mention',
    })
  })
})

describe('changing state', () => {
  it('marks the matching Inbox items done and reports how many', async () => {
    const count = await repository.markInboxNotificationsDone(
      'ten_1',
      'usr_1',
      { reason: 'mention', groupKey: 'run:run_1' },
      100n
    )

    expect(count).toBe(3)
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        userId: 'usr_1',
        archivedAt: null,
        OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: 100n } }],
        reason: 'mention',
        groupKey: 'run:run_1',
      },
      data: { archivedAt: 100n },
    })
  })

  it('never touches another person: the user is always in the filter', async () => {
    await repository.markInboxNotificationsDone('ten_1', 'usr_1', {}, 100n)

    expect(prisma.notification.updateMany.mock.calls[0]![0].where.userId).toBe(
      'usr_1'
    )
  })

  it('marks items done by dedupe prefix and kind', async () => {
    await repository.markNotificationsDoneByDedupePrefix(
      'ten_1',
      'run:run_1:agent.stale:',
      100n,
      ['agent.stale']
    )

    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        archivedAt: null,
        dedupeKey: { startsWith: 'run:run_1:agent.stale:' },
        kind: { in: ['agent.stale'] },
      },
      data: { archivedAt: 100n },
    })
  })

  it('ends a snooze when the item is read', async () => {
    await repository.markNotificationRead('ntf_1', 100n)

    expect(prisma.notification.update).toHaveBeenCalledWith({
      where: { id: 'ntf_1' },
      data: { readAt: 100n, snoozedUntil: null },
    })
  })

  it('stores the reason, actor and group when creating, and upserts on a retry key', async () => {
    prisma.notification.upsert.mockResolvedValue({ id: 'ntf_1' })
    const data = {
      id: 'ntf_1',
      tenantId: 'ten_1',
      userId: 'usr_1',
      kind: 'agent.failed',
      title: 'Failed',
      subjectType: 'run',
      subjectId: 'run_1',
      createdAt: 1n,
      dedupeKey: 'run:run_1:agent.failed:agex_1',
      reason: 'agent-failed',
      actorType: 'agent',
      actorId: 'agex_1',
      groupKey: 'run:run_1',
    }

    await repository.createNotification(data)

    expect(prisma.notification.upsert).toHaveBeenCalledWith({
      where: { dedupeKey: 'run:run_1:agent.failed:agex_1' },
      create: data,
      update: {},
    })
  })
})
