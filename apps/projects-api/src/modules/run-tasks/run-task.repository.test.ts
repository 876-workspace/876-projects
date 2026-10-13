import { beforeEach, describe, expect, it, vi } from 'vitest'

type SyncState = {
  runId: string
  id: string
  revision: number
  snapshotHash: string
}
type SyncTask = {
  origin: string
  id: string
  tenantId: string
  projectId: string
  issueId: string
  parentTaskId: string | null
  title: string
  status: string
  position: number
  startedAt: bigint | null
  completedAt: bigint | null
  canceledAt: bigint | null
  revision: number
  updatedAt: bigint
}
type SyncLink = {
  id: string
  taskId: string
  harnessSessionId: string
  harnessKey: string
  externalListId: string
  externalTaskId: string
  lastExternalRevision: number | null
  lastSyncedAt: bigint
  metadata: Record<string, unknown> | null
  task: SyncTask
}

type NewSyncTask = Partial<SyncTask> &
  Pick<
    SyncTask,
    | 'id'
    | 'tenantId'
    | 'projectId'
    | 'issueId'
    | 'title'
    | 'status'
    | 'position'
    | 'updatedAt'
  >

const memory = vi.hoisted(() => ({
  states: new Map<string, SyncState>(),
  tasks: new Map<string, SyncTask>(),
  links: new Map<string, SyncLink>(),
  taskCreates: 0,
  taskUpdates: 0,
}))

function syncKey(sessionId: string, harnessKey: string, listId: string) {
  return `${sessionId}:${harnessKey}:${listId}`
}

const tx = {
  runTaskAttempt: {
    findMany: vi.fn(async () => []),
    createMany: vi.fn(async () => ({ count: 0 })),
    findFirst: vi.fn(async () => null),
    create: vi.fn(async (args: { data: Record<string, unknown> }) => args.data),
    count: vi.fn(async () => 0),
  },
  harnessSession: { updateMany: vi.fn(async () => ({ count: 1 })) },
  execution: { updateMany: vi.fn(async () => ({ count: 1 })) },
  $queryRaw: vi.fn(async () => [{ status: 'implementing' }]),
  runTaskSyncState: {
    update: vi.fn(
      async (args: { where: { id: string }; data: Partial<SyncState> }) => {
        const state = [...memory.states.values()].find(
          (state) => state.id === args.where.id
        )
        if (!state) throw new Error('Sync state was not found.')
        Object.assign(state, args.data)
        return state
      }
    ),
    findUnique: vi.fn(async (args: { where: Record<string, unknown> }) => {
      const key = args.where.harnessSessionId_harnessKey_externalListId as {
        harnessSessionId: string
        harnessKey: string
        externalListId: string
      }
      return (
        memory.states.get(
          syncKey(key.harnessSessionId, key.harnessKey, key.externalListId)
        ) ?? null
      )
    }),
    upsert: vi.fn(
      async (args: {
        where: {
          harnessSessionId_harnessKey_externalListId: {
            harnessSessionId: string
            harnessKey: string
            externalListId: string
          }
        }
        create: SyncState & {
          tenantId: string
          runId: string
          lastSyncedAt: bigint
        }
        update: Partial<SyncState> & { lastSyncedAt: bigint }
      }) => {
        const { harnessSessionId, harnessKey, externalListId } =
          args.where.harnessSessionId_harnessKey_externalListId
        const key = syncKey(harnessSessionId, harnessKey, externalListId)
        const prior = memory.states.get(key)
        const next = prior ? { ...prior, ...args.update } : { ...args.create }
        memory.states.set(key, next)
        return next
      }
    ),
  },
  runTaskSyncLink: {
    createMany: vi.fn(async (args: { data: Omit<SyncLink, 'task'>[] }) => {
      for (const data of args.data) await tx.runTaskSyncLink.create({ data })
      return { count: args.data.length }
    }),
    findMany: vi.fn(
      async (args: {
        where: {
          tenantId: string
          harnessSessionId: string
          harnessKey: string
          externalListId: string
          taskId?: string
          id?: { not: string }
        }
      }) =>
        [...memory.links.values()].filter((link) =>
          args.where.taskId
            ? link.taskId === args.where.taskId &&
              link.id !== args.where.id?.not
            : link.harnessSessionId === args.where.harnessSessionId &&
              link.harnessKey === args.where.harnessKey &&
              link.externalListId === args.where.externalListId
        )
    ),
    create: vi.fn(async (args: { data: Omit<SyncLink, 'task'> }) => {
      const task = memory.tasks.get(args.data.taskId)
      if (!task) throw new Error('Sync link task was not created.')
      memory.links.set(args.data.id, { ...args.data, task })
      return args.data
    }),
    update: vi.fn(
      async (args: { where: { id: string }; data: Partial<SyncLink> }) => {
        const link = memory.links.get(args.where.id)
        if (!link) throw new Error('Sync link was not found.')
        Object.assign(link, args.data)
        return link
      }
    ),
  },
  runTask: {
    findMany: vi.fn(async (args: { where: { id: { in: string[] } } }) =>
      args.where.id.in.flatMap((id) => memory.tasks.get(id) ?? [])
    ),
    createMany: vi.fn(async (args: { data: NewSyncTask[] }) => {
      for (const data of args.data) await tx.runTask.create({ data })
      return { count: args.data.length }
    }),
    create: vi.fn(async (args: { data: NewSyncTask }) => {
      memory.taskCreates += 1
      const task: SyncTask = {
        origin: 'harness',
        parentTaskId: null,
        startedAt: null,
        completedAt: null,
        canceledAt: null,
        revision: 1,
        ...args.data,
      }
      memory.tasks.set(task.id, task)
      return task
    }),
    update: vi.fn(
      async (args: {
        where: { id: string }
        data: Partial<SyncTask> & { revision?: { increment: number } }
      }) => {
        memory.taskUpdates += 1
        const task = memory.tasks.get(args.where.id)
        if (!task) throw new Error('Task was not found.')
        const { revision, ...data } = args.data
        Object.assign(task, data)
        if (revision) task.revision += revision.increment
        return task
      }
    ),
    updateMany: vi.fn(async () => ({ count: 0 })),
  },
}

vi.mock('../../db/index.js', () => ({
  prisma: {
    $transaction: async (
      operation: (transaction: typeof tx) => Promise<unknown>
    ) => operation(tx),
  },
}))

const { applyNativeTaskSnapshot } = await import('./run-task.repository.js')

function snapshot(params: {
  listId?: string
  revision: number | null
  snapshotHash: string
  rows: Array<{
    id: string
    externalTaskId: string
    title: string
    status: string
    parentExternalTaskId: string | null
    position: number
    metadata: Record<string, unknown> | null
  }>
  authoritative?: boolean
}) {
  return applyNativeTaskSnapshot({
    stateId: `sync_${params.listId ?? 'default'}`,
    tenantId: 'ten_1',
    projectId: 'prj_1',
    issueId: 'iss_1',
    runId: 'imprun_1',
    sessionId: 'hses_1',
    harnessKey: 'codex',
    listId: params.listId ?? '',
    revision: params.revision,
    snapshotHash: params.snapshotHash,
    authoritative: params.authoritative ?? false,
    rows: params.rows,
    timestamp: 200n,
  })
}

function row(
  overrides: Partial<Parameters<typeof snapshot>[0]['rows'][number]> = {}
) {
  return {
    id: 'itask_1',
    externalTaskId: 'native_1',
    title: 'Update contracts',
    status: 'pending',
    parentExternalTaskId: null,
    position: 0,
    metadata: { source: 'editor' },
    ...overrides,
  }
}

beforeEach(() => {
  memory.states.clear()
  memory.tasks.clear()
  memory.links.clear()
  memory.taskCreates = 0
  memory.taskUpdates = 0
  vi.clearAllMocks()
  tx.$queryRaw.mockResolvedValue([{ status: 'implementing' }])
  tx.harnessSession.updateMany.mockClear()
  tx.execution.updateMany.mockClear()
})

describe('native implementation task snapshots', () => {
  it('keeps repeated snapshots idempotent and scopes native identity by list', async () => {
    const initial = {
      revision: 1,
      snapshotHash: 'hash-1',
      rows: [row()],
    }
    expect(await snapshot(initial)).toMatchObject({
      stale: false,
      revision: 1,
      created: ['itask_1'],
      updated: [],
      unchanged: [],
      removed: [],
    })
    expect(tx.harnessSession.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'ten_1', id: 'hses_1', status: 'active' },
      data: { lastSeenAt: 200n, updatedAt: 200n },
    })
    expect(await snapshot(initial)).toMatchObject({
      stale: false,
      revision: 1,
      created: [],
      updated: [],
      unchanged: ['itask_1'],
      removed: [],
    })
    expect(memory.taskCreates).toBe(1)
    expect(memory.taskUpdates).toBe(0)
    expect(tx.harnessSession.updateMany).toHaveBeenCalledTimes(1)
    expect(tx.execution.updateMany).toHaveBeenCalledTimes(1)
    expect(tx.runTaskSyncState.upsert).toHaveBeenCalledTimes(1)
    expect(tx.runTaskSyncLink.update).not.toHaveBeenCalled()
    expect(tx.runTaskAttempt.createMany).toHaveBeenCalledTimes(1)

    expect(
      await snapshot({
        ...initial,
        listId: 'another-list',
        rows: [row({ id: 'itask_2' })],
      })
    ).toMatchObject({ created: ['itask_2'] })
    expect(memory.taskCreates).toBe(2)
  })

  it('links native parent tasks after every row has a stable Projects ID', async () => {
    await snapshot({
      revision: 1,
      snapshotHash: 'parent-tree',
      rows: [
        row({
          id: 'itask_child',
          externalTaskId: 'child',
          parentExternalTaskId: 'parent',
        }),
        row({
          id: 'itask_parent',
          externalTaskId: 'parent',
          title: 'Parent',
        }),
      ],
    })

    expect(memory.tasks.get('itask_child')?.parentTaskId).toBe('itask_parent')
  })

  it('advances only the revision fence for identical content so delayed writes stay rejected', async () => {
    await snapshot({ revision: 1, snapshotHash: 'same', rows: [row()] })
    expect(
      await snapshot({ revision: 3, snapshotHash: 'same', rows: [row()] })
    ).toMatchObject({ revision: 3, updated: [] })
    expect(tx.runTaskSyncState.update).toHaveBeenCalledWith({
      where: { id: 'sync_default' },
      data: { revision: 3 },
    })
    expect(tx.runTaskSyncLink.update).not.toHaveBeenCalled()
    expect(tx.harnessSession.updateMany).toHaveBeenCalledTimes(1)
    expect(tx.execution.updateMany).toHaveBeenCalledTimes(1)
    expect(tx.runTaskAttempt.createMany).toHaveBeenCalledTimes(1)
    expect(
      await snapshot({
        revision: 2,
        snapshotHash: 'delayed',
        rows: [row({ title: 'Delayed' })],
      })
    ).toEqual({ stale: true, revision: 3 })
    expect(memory.taskUpdates).toBe(0)
  })

  it('rejects older and same-revision conflicting snapshots before applying rows', async () => {
    await snapshot({ revision: 3, snapshotHash: 'current', rows: [row()] })

    expect(
      await snapshot({
        revision: 2,
        snapshotHash: 'older',
        rows: [row({ title: 'Old' })],
      })
    ).toEqual({ stale: true, revision: 3 })
    expect(
      await snapshot({
        revision: 3,
        snapshotHash: 'conflict',
        rows: [row({ title: 'Conflict' })],
      })
    ).toEqual({ stale: true, revision: 3 })
    expect(memory.tasks.get('itask_1')?.title).toBe('Update contracts')
    expect(memory.taskUpdates).toBe(0)
  })

  it('cancels omitted linked tasks only for authoritative snapshots and reports removal once', async () => {
    await snapshot({ revision: 1, snapshotHash: 'one-task', rows: [row()] })

    expect(
      await snapshot({
        revision: 2,
        snapshotHash: 'empty-list',
        rows: [],
        authoritative: true,
      })
    ).toMatchObject({ removed: ['itask_1'], revision: 2 })
    expect(memory.tasks.get('itask_1')).toMatchObject({
      status: 'canceled',
      canceledAt: 200n,
    })
    expect(
      await snapshot({
        revision: 2,
        snapshotHash: 'empty-list',
        rows: [],
        authoritative: true,
      })
    ).toMatchObject({ removed: [] })
  })
})
