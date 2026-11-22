import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Concurrency & lock-order verification between Goal soft-deletion
 * (`deleteGoal`) and every Issue path that sets `Issue.goalId`
 * (`create`, `update`, `assignIssueStructure`, `createIssueInTransaction`,
 * `updateForIntegration`).
 *
 * Simulates PostgreSQL READ COMMITTED row locks (`FOR UPDATE` vs `FOR SHARE`)
 * with wait-for cycle deadlock detection and EvalPlanQual re-evaluation of
 * `deleted_at IS NULL` after acquiring a lock.
 */

type LockMode = 'share' | 'update'

type LockEntry = {
  holders: Map<number, LockMode>
  waiters: Array<{
    txId: number
    mode: LockMode
    resolve: () => void
  }>
}

type GoalState = {
  id: string
  tenantId: string
  projectId: string
  parentGoalId: string | null
  key: string
  name: string
  description: string | null
  summary: string | null
  status: string
  ownerUserId: string | null
  startDate: bigint | null
  targetDate: bigint | null
  completedAt: bigint | null
  position: number
  clientVisible: boolean
  deletedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
}

type IssueState = {
  id: string
  tenantId: string
  projectId: string | null
  teamId: string | null
  number: number
  identifier: string
  title: string
  summary: string | null
  description: string | null
  descriptionProvenance: string | null
  templateId: string | null
  templateVersion: number | null
  status: string
  workflowStateId: string
  typeKey: string
  workItemTypeId: string | null
  workKind: string | null
  goalId: string | null
  taskListId: string | null
  cycleId: string | null
  releaseId: string | null
  introducedInReleaseId: string | null
  priority: string
  assigneeUserId: string | null
  creatorUserId: string | null
  creatorActorType: string
  creatorActorId: string | null
  parentIssueId: string | null
  estimate: number | null
  dueDate: bigint | null
  plannedStartDate: bigint | null
  plannedFinishDate: bigint | null
  plannedDurationMinutes: number | null
  position: number
  revision: number
  clientVisible: boolean
  startedAt: bigint | null
  completedAt: bigint | null
  canceledAt: bigint | null
  archivedAt: bigint | null
  deletedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
  project: { key: string } | null
  labels: Array<{ label: { id: string; name: string } }>
}

const {
  TENANT_ID,
  ORG_ID,
  PROJECT_ID,
  GOAL_ID,
  NOW,
  RowLockManager,
  makeGoal,
  makeIssue,
  state,
  prismaMock,
} = vi.hoisted(() => {
  const TENANT = 'prjten_race'
  const ORG = 'org_race'
  const PROJECT = 'prj_race'
  const GOAL = 'ms_race'
  const TIMESTAMP = 1800000000n

  class DeadlockError extends Error {
    constructor(txId: number, resource: string) {
      super(`Deadlock detected for tx ${txId} waiting on ${resource}`)
    }
  }

  class LockManager {
    private locks = new Map<string, LockEntry>()
    private waitingOn = new Map<number, { resource: string; mode: LockMode }>()
    private acquiredOrder: Array<{
      txId: number
      resource: string
      mode: LockMode
    }> = []

    getLockLog() {
      return [...this.acquiredOrder]
    }

    private getEntry(resource: string): LockEntry {
      let entry = this.locks.get(resource)
      if (!entry) {
        entry = { holders: new Map(), waiters: [] }
        this.locks.set(resource, entry)
      }
      return entry
    }

    private canGrant(entry: LockEntry, txId: number, mode: LockMode): boolean {
      for (const [holderId, holderMode] of entry.holders) {
        if (holderId === txId) continue
        if (mode === 'update' || holderMode === 'update') return false
      }
      return true
    }

    private hasDeadlockCycle(startTxId: number, resource: string): boolean {
      const visited = new Set<number>()
      const stack: number[] = []
      const entry = this.locks.get(resource)
      if (entry) {
        for (const holderId of entry.holders.keys()) {
          if (holderId !== startTxId) stack.push(holderId)
        }
      }
      while (stack.length > 0) {
        const current = stack.pop()!
        if (current === startTxId) return true
        if (visited.has(current)) continue
        visited.add(current)
        const wait = this.waitingOn.get(current)
        if (!wait) continue
        const waitedEntry = this.locks.get(wait.resource)
        if (!waitedEntry) continue
        for (const holderId of waitedEntry.holders.keys()) {
          if (holderId !== current) stack.push(holderId)
        }
      }
      return false
    }

    async acquire(
      txId: number,
      resource: string,
      mode: LockMode
    ): Promise<void> {
      const entry = this.getEntry(resource)
      const existing = entry.holders.get(txId)
      if (existing === 'update' || (existing === 'share' && mode === 'share')) {
        return
      }
      if (!this.canGrant(entry, txId, mode)) {
        if (this.hasDeadlockCycle(txId, resource)) {
          throw new DeadlockError(txId, resource)
        }
        this.waitingOn.set(txId, { resource, mode })
        await new Promise<void>((resolve) => {
          entry.waiters.push({ txId, mode, resolve })
        })
        this.waitingOn.delete(txId)
      }
      const upgraded =
        entry.holders.get(txId) === 'update' || mode === 'update'
          ? 'update'
          : 'share'
      entry.holders.set(txId, upgraded)
      this.acquiredOrder.push({ txId, resource, mode })
    }

    releaseAll(txId: number): void {
      this.waitingOn.delete(txId)
      for (const entry of this.locks.values()) {
        if (!entry.holders.delete(txId)) continue
        let progressed = true
        while (progressed && entry.waiters.length > 0) {
          progressed = false
          const next = entry.waiters[0]!
          if (this.canGrant(entry, next.txId, next.mode)) {
            entry.waiters.shift()
            const upgraded =
              entry.holders.get(next.txId) === 'update' ||
              next.mode === 'update'
                ? 'update'
                : 'share'
            entry.holders.set(next.txId, upgraded)
            next.resolve()
            progressed = true
          }
        }
      }
    }
  }

  function buildGoal(overrides: Partial<GoalState> = {}): GoalState {
    return {
      id: GOAL,
      tenantId: TENANT,
      projectId: PROJECT,
      parentGoalId: null,
      key: 'launch',
      name: 'Launch',
      description: null,
      summary: null,
      status: 'open',
      ownerUserId: null,
      startDate: null,
      targetDate: null,
      completedAt: null,
      position: 0,
      clientVisible: false,
      deletedAt: null,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      ...overrides,
    }
  }

  function buildIssue(
    id: string,
    number: number,
    overrides: Partial<IssueState> = {}
  ): IssueState {
    return {
      id,
      tenantId: TENANT,
      projectId: PROJECT,
      teamId: null,
      number,
      identifier: `RACE-${number}`,
      title: `Issue ${number}`,
      summary: null,
      description: null,
      descriptionProvenance: null,
      templateId: null,
      templateVersion: null,
      status: 'todo',
      workflowStateId: 'wfs_todo',
      typeKey: 'task',
      workItemTypeId: 'wit_task',
      workKind: null,
      goalId: null,
      taskListId: null,
      cycleId: null,
      releaseId: null,
      introducedInReleaseId: null,
      priority: 'none',
      assigneeUserId: null,
      creatorUserId: null,
      creatorActorType: 'system',
      creatorActorId: null,
      parentIssueId: null,
      estimate: null,
      dueDate: null,
      plannedStartDate: null,
      plannedFinishDate: null,
      plannedDurationMinutes: null,
      position: 0,
      revision: 1,
      clientVisible: false,
      startedAt: null,
      completedAt: null,
      canceledAt: null,
      archivedAt: null,
      deletedAt: null,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      project: { key: 'RACE' },
      labels: [],
      ...overrides,
    }
  }

  const db: {
    goals: Map<string, GoalState>
    issues: Map<string, IssueState>
    events: Array<{
      issueId: string
      type: string
      fromValue: string | null
      toValue: string | null
    }>
    nextNumber: number
    nextTxId: number
    locks: LockManager
    hooks: {
      onGoalLockAcquired?: (info: {
        txId: number
        goalId: string
        mode: LockMode
      }) => Promise<void> | void
      onBeforeGoalLock?: (info: {
        txId: number
        goalId: string
        mode: LockMode
      }) => Promise<void> | void
    }
  } = {
    goals: new Map(),
    issues: new Map(),
    events: [],
    nextNumber: 10,
    nextTxId: 1,
    locks: new LockManager(),
    hooks: {},
  }

  function makeTxClient(
    txId: number,
    stagedGoals: Map<string, GoalState>,
    stagedIssues: Map<string, IssueState>
  ) {
    const readGoal = (id: string) => stagedGoals.get(id) ?? db.goals.get(id)
    const readIssue = (id: string) => stagedIssues.get(id) ?? db.issues.get(id)

    const allCurrentIssues = () => {
      const merged = new Map(db.issues)
      for (const [id, row] of stagedIssues) merged.set(id, row)
      return [...merged.values()]
    }

    return {
      $executeRaw: vi.fn(async () => 1),
      $queryRaw: vi.fn(
        async (strings: TemplateStringsArray, ...values: unknown[]) => {
          const sql = strings.join(' ')
          if (sql.includes('projects_goals')) {
            const tenantId = values[0] as string
            const goalId = values[1] as string
            const mode: LockMode = sql.includes('FOR UPDATE')
              ? 'update'
              : 'share'
            await db.hooks.onBeforeGoalLock?.({ txId, goalId, mode })
            await db.locks.acquire(txId, `goal:${goalId}`, mode)
            await db.hooks.onGoalLockAcquired?.({ txId, goalId, mode })
            // EvalPlanQual: re-read committed/staged row after acquiring lock.
            const row = readGoal(goalId)
            if (!row || row.tenantId !== tenantId || row.deletedAt !== null) {
              return []
            }
            return [{ id: row.id, projectId: row.projectId }]
          }
          if (sql.includes('projects_issues')) {
            const tenantId = values[0] as string
            const byId = values[1] as boolean
            const ref = (byId ? values[2] : values[4]) as string
            const candidate = allCurrentIssues().find(
              (row) =>
                row.tenantId === tenantId &&
                (byId ? row.id === ref : row.identifier === ref)
            )
            if (candidate) {
              await db.locks.acquire(txId, `issue:${candidate.id}`, 'update')
              return [{ id: candidate.id }]
            }
            return []
          }
          if (sql.includes('projects_issue_sequences')) {
            const prefix = values[1] as string
            const number = db.nextNumber++
            return [{ key: prefix, number }]
          }
          return []
        }
      ),
      project: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          where.id === PROJECT
            ? { id: PROJECT, tenantId: TENANT, key: 'RACE' }
            : null
        ),
        findFirst: vi.fn(
          async ({ where }: { where: { id: string; tenantId: string } }) =>
            where.id === PROJECT && where.tenantId === TENANT
              ? { id: PROJECT, tenantId: TENANT, key: 'RACE' }
              : null
        ),
      },
      projectTeam: { findFirst: vi.fn(async () => null) },
      workflowState: {
        findFirst: vi.fn(
          async ({ where }: { where: { id?: string; key?: string } }) =>
            where.id === 'wfs_todo' || where.key === 'todo'
              ? {
                  id: 'wfs_todo',
                  tenantId: TENANT,
                  key: 'todo',
                  name: 'To do',
                  category: 'unstarted',
                  isDefault: true,
                  archivedAt: null,
                }
              : null
        ),
      },
      goal: {
        findFirst: vi.fn(
          async ({
            where,
          }: {
            where: { tenantId: string; id: string; deletedAt?: null }
          }) => {
            const row = readGoal(where.id)
            if (!row || row.tenantId !== where.tenantId) return null
            if (where.deletedAt === null && row.deletedAt !== null) return null
            return { ...row }
          }
        ),
        updateMany: vi.fn(async () => ({ count: 0 })),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: Partial<GoalState>
          }) => {
            const current = readGoal(where.id)
            if (!current) throw new Error('Goal not found')
            const next = { ...current, ...data }
            stagedGoals.set(where.id, next)
            return { ...next }
          }
        ),
      },
      issue: {
        findMany: vi.fn(
          async ({
            where,
          }: {
            where: { tenantId: string; goalId?: string; deletedAt?: null }
          }) =>
            allCurrentIssues()
              .filter(
                (row) =>
                  row.tenantId === where.tenantId &&
                  (where.goalId === undefined || row.goalId === where.goalId) &&
                  (where.deletedAt !== null || row.deletedAt === null)
              )
              .sort((a, b) => a.id.localeCompare(b.id))
              .map((row) => ({ id: row.id }))
        ),
        findFirst: vi.fn(
          async ({
            where,
          }: {
            where: { tenantId: string; id?: string; identifier?: string }
          }) => {
            const found = allCurrentIssues().find(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.id
                  ? row.id === where.id
                  : row.identifier === where.identifier)
            )
            return found ? { ...found } : null
          }
        ),
        create: vi.fn(
          async ({ data }: { data: Partial<IssueState> & { id: string } }) => {
            const created = buildIssue(data.id, data.number ?? 1, data)
            stagedIssues.set(created.id, created)
            return { ...created }
          }
        ),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: {
              id?: string
              tenantId_id?: { tenantId: string; id: string }
            }
            data: Partial<IssueState> & { revision?: { increment: number } }
          }) => {
            const id = where.id ?? where.tenantId_id!.id
            const current = readIssue(id)
            if (!current) throw new Error('Issue not found')
            const { revision, ...rest } = data
            const next: IssueState = {
              ...current,
              ...rest,
              revision: revision
                ? current.revision + revision.increment
                : current.revision,
            }
            stagedIssues.set(id, next)
            return { ...next }
          }
        ),
      },
      issueIdentifierAlias: { create: vi.fn(async () => ({})) },
      issueEvent: {
        create: vi.fn(
          async ({
            data,
          }: {
            data: {
              issueId: string
              type: string
              fromValue?: string | null
              toValue?: string | null
            }
          }) => {
            db.events.push({
              issueId: data.issueId,
              type: data.type,
              fromValue: data.fromValue ?? null,
              toValue: data.toValue ?? null,
            })
            return data
          }
        ),
      },
      activityEvent: { create: vi.fn(async () => ({})) },
      taskList: { updateMany: vi.fn(async () => ({ count: 0 })) },
      comment: { groupBy: vi.fn(async () => []) },
      issueLabel: {
        findMany: vi.fn(async () => []),
        deleteMany: vi.fn(async () => ({ count: 0 })),
        createMany: vi.fn(async () => ({ count: 0 })),
      },
    }
  }

  const rootClient = {
    $transaction: vi.fn(
      async <T>(
        callback: (tx: ReturnType<typeof makeTxClient>) => Promise<T>
      ): Promise<T> => {
        const txId = db.nextTxId++
        const stagedGoals = new Map<string, GoalState>()
        const stagedIssues = new Map<string, IssueState>()
        const tx = makeTxClient(txId, stagedGoals, stagedIssues)
        try {
          const result = await callback(tx)
          for (const [id, row] of stagedGoals) db.goals.set(id, row)
          for (const [id, row] of stagedIssues) db.issues.set(id, row)
          return result
        } finally {
          db.locks.releaseAll(txId)
        }
      }
    ),
    goal: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; id: string; deletedAt?: null }
        }) => {
          const row = db.goals.get(where.id)
          if (!row || row.tenantId !== where.tenantId) return null
          if (where.deletedAt === null && row.deletedAt !== null) return null
          return { ...row }
        }
      ),
    },
    issue: {
      findFirst: vi.fn(
        async ({ where }: { where: { tenantId: string; id?: string } }) => {
          const row = where.id ? db.issues.get(where.id) : undefined
          return row && row.tenantId === where.tenantId ? { ...row } : null
        }
      ),
      groupBy: vi.fn(async () => []),
      update: vi.fn(),
    },
    comment: { groupBy: vi.fn(async () => []) },
    issueLabel: { findMany: vi.fn(async () => []) },
    workItemType: {
      findFirst: vi.fn(async () => ({
        id: 'wit_task',
        tenantId: TENANT,
        key: 'task',
        name: 'Task',
        hierarchyLevel: 1,
        isDefault: true,
        archivedAt: null,
      })),
    },
    workflowState: {
      findFirst: vi.fn(async () => ({
        id: 'wfs_todo',
        tenantId: TENANT,
        key: 'todo',
        name: 'To do',
        category: 'unstarted',
        isDefault: true,
        archivedAt: null,
      })),
      findMany: vi.fn(async () => []),
    },
    customField: { findMany: vi.fn(async () => []) },
    customFieldValue: { findMany: vi.fn(async () => []) },
  }

  return {
    TENANT_ID: TENANT,
    ORG_ID: ORG,
    PROJECT_ID: PROJECT,
    GOAL_ID: GOAL,
    NOW: TIMESTAMP,
    RowLockManager: LockManager,
    makeGoal: buildGoal,
    makeIssue: buildIssue,
    state: db,
    prismaMock: rootClient,
  }
})

function createDeferred() {
  let resolve!: () => void
  const promise = new Promise<void>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

vi.mock('../../../db/index.js', () => ({ prisma: prismaMock }))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: TENANT_ID,
    organizationId: ORG_ID,
    triageProjectId: PROJECT_ID,
  })),
  resolveOrganizationId: vi.fn(async () => ORG_ID),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: vi.fn(async () => ({
    id: PROJECT_ID,
    tenantId: TENANT_ID,
    key: 'RACE',
    defaultWorkItemTypeId: 'wit_task',
  })),
}))
vi.mock('../../labels/index.js', () => ({
  resolveLabel: vi.fn(async () => null),
  collapseGroupSelection: vi.fn(async (_t: string, ids: string[]) => ({
    data: ids,
    error: null,
  })),
}))
vi.mock('../../layouts/index.js', () => ({
  enforceLayoutRules: vi.fn(async () => ({ error: null })),
}))
vi.mock('../../workflows/index.js', () => ({
  checkTransition: vi.fn(async () => ({ error: null })),
}))
vi.mock('../../automation/index.js', () => ({
  appendOutboxEvent: vi.fn(async () => undefined),
}))
vi.mock('../../collaboration/index.js', () => ({
  mentionedUserIds: vi.fn(() => []),
  ensureFollows: vi.fn(async () => undefined),
  notifyMentionedUsers: vi.fn(async () => undefined),
}))
vi.mock('../../releases/index.js', () => ({
  resolveReleaseById: vi.fn(async () => null),
  shippedStateForIssues: vi.fn(async () => new Map()),
}))
vi.mock('../issue-links.service.js', () => ({
  summarizeLinks: vi.fn(async () => new Map()),
}))
vi.mock('../../delivery/delivery.status-cascade.js', () => ({
  cascadeGoalStatusSafely: vi.fn(async () => undefined),
}))

const workStructureRepo = await import(
  '../../work-structure/work-structure.repository.js'
)
const issuesService = await import('../issues.service.js')
const issuesRepo = await import('../issues.repository.js')

beforeEach(() => {
  vi.clearAllMocks()
  state.goals.clear()
  state.issues.clear()
  state.events.length = 0
  state.nextNumber = 10
  state.nextTxId = 1
  state.locks = new RowLockManager()
  state.hooks = {}
  state.goals.set(GOAL_ID, makeGoal())
})

function liveIssuesForGoal(goalId: string) {
  return [...state.issues.values()].filter(
    (issue) => issue.deletedAt === null && issue.goalId === goalId
  )
}

describe('Goal deletion vs Issue.goalId race protection (both lock orders)', () => {
  it('create: when deleteGoal wins the Goal lock first, concurrent issue create fails closed with goal-not-found', async () => {
    const deleteLocked = createDeferred()
    const releaseDelete = createDeferred()
    let sawShareWait = false

    state.hooks = {
      onGoalLockAcquired: async ({ mode }) => {
        if (mode === 'update') {
          deleteLocked.resolve()
          await releaseDelete.promise
        }
      },
      onBeforeGoalLock: async ({ mode }) => {
        if (mode === 'share') {
          await deleteLocked.promise
          sawShareWait = true
          queueMicrotask(() => releaseDelete.resolve())
        }
      },
    }

    const deletePromise = workStructureRepo.deleteGoal(
      TENANT_ID,
      PROJECT_ID,
      GOAL_ID,
      NOW
    )
    await deleteLocked.promise
    const createPromise = issuesService.create(ORG_ID, {
      projectId: PROJECT_ID,
      title: 'Raced issue',
      goalId: GOAL_ID,
    })

    const [deleted, created] = await Promise.all([deletePromise, createPromise])

    expect(sawShareWait).toBe(true)
    expect(deleted).toEqual({ status: 'deleted', clearedIssueCount: 0 })
    expect(created.data).toBeNull()
    expect(created.error?.code).toBe('projects/goal-not-found')
    expect(liveIssuesForGoal(GOAL_ID)).toEqual([])
  })

  it('create: when issue create wins FOR SHARE first, concurrent deleteGoal sees the new Issue and refuses', async () => {
    const shareLocked = createDeferred()
    const releaseCreate = createDeferred()

    state.hooks = {
      onGoalLockAcquired: async ({ mode }) => {
        if (mode === 'share') {
          shareLocked.resolve()
          await releaseCreate.promise
        }
      },
      onBeforeGoalLock: async ({ mode }) => {
        if (mode === 'update') {
          await shareLocked.promise
          queueMicrotask(() => releaseCreate.resolve())
        }
      },
    }

    const createPromise = issuesService.create(ORG_ID, {
      projectId: PROJECT_ID,
      title: 'First issue',
      goalId: GOAL_ID,
    })
    await shareLocked.promise
    const deletePromise = workStructureRepo.deleteGoal(
      TENANT_ID,
      PROJECT_ID,
      GOAL_ID,
      NOW
    )

    const [created, deleted] = await Promise.all([createPromise, deletePromise])

    expect(created.error).toBeNull()
    expect(created.data?.goal?.id).toBe(GOAL_ID)
    expect(deleted).toEqual({ status: 'has-issues', issueCount: 1 })
    expect(state.goals.get(GOAL_ID)?.deletedAt).toBeNull()
    expect(liveIssuesForGoal(GOAL_ID)).toHaveLength(1)
  })

  it('update: delete-first order refuses attaching Issue to deleted Goal; attach-first order causes deleteGoal to refuse', async () => {
    const issue = makeIssue('iss_1', 1, { goalId: null })
    state.issues.set(issue.id, issue)

    const deleteLocked = createDeferred()
    const releaseDelete = createDeferred()
    state.hooks = {
      onGoalLockAcquired: async ({ mode }) => {
        if (mode === 'update') {
          deleteLocked.resolve()
          await releaseDelete.promise
        }
      },
      onBeforeGoalLock: async ({ mode }) => {
        if (mode === 'share') {
          await deleteLocked.promise
          queueMicrotask(() => releaseDelete.resolve())
        }
      },
    }

    const deleteP1 = workStructureRepo.deleteGoal(
      TENANT_ID,
      PROJECT_ID,
      GOAL_ID,
      NOW
    )
    await deleteLocked.promise
    const updateP1 = issuesService.update(ORG_ID, issue.id, { goalId: GOAL_ID })
    const [del1, upd1] = await Promise.all([deleteP1, updateP1])
    expect(del1).toEqual({ status: 'deleted', clearedIssueCount: 0 })
    expect(upd1.error?.code).toBe('projects/goal-not-found')
    expect(state.issues.get(issue.id)?.goalId).toBeNull()

    state.goals.set(GOAL_ID, makeGoal())
    state.locks = new RowLockManager()
    const shareLocked = createDeferred()
    const releaseUpdate = createDeferred()
    state.hooks = {
      onGoalLockAcquired: async ({ mode }) => {
        if (mode === 'share') {
          shareLocked.resolve()
          await releaseUpdate.promise
        }
      },
      onBeforeGoalLock: async ({ mode }) => {
        if (mode === 'update') {
          await shareLocked.promise
          queueMicrotask(() => releaseUpdate.resolve())
        }
      },
    }

    const updateP2 = issuesService.update(ORG_ID, issue.id, { goalId: GOAL_ID })
    await shareLocked.promise
    const deleteP2 = workStructureRepo.deleteGoal(
      TENANT_ID,
      PROJECT_ID,
      GOAL_ID,
      NOW
    )
    const [upd2, del2] = await Promise.all([updateP2, deleteP2])
    expect(upd2.error).toBeNull()
    expect(del2).toEqual({ status: 'has-issues', issueCount: 1 })
    expect(state.goals.get(GOAL_ID)?.deletedAt).toBeNull()
    expect(state.issues.get(issue.id)?.goalId).toBe(GOAL_ID)
  })

  it('update + deleteGoal(clearIssues: true): consistent Goal -> Issue lock order never deadlocks in either order', async () => {
    for (const deleteFirst of [true, false]) {
      state.goals.clear()
      state.issues.clear()
      state.events.length = 0
      state.locks = new RowLockManager()
      state.goals.set(GOAL_ID, makeGoal())
      state.issues.set('iss_1', makeIssue('iss_1', 1, { goalId: GOAL_ID }))

      const firstLocked = createDeferred()
      const releaseFirst = createDeferred()
      const firstMode: LockMode = deleteFirst ? 'update' : 'share'
      const secondMode: LockMode = deleteFirst ? 'share' : 'update'

      state.hooks = {
        onGoalLockAcquired: async ({ mode }) => {
          if (mode === firstMode) {
            firstLocked.resolve()
            await releaseFirst.promise
          }
        },
        onBeforeGoalLock: async ({ mode }) => {
          if (mode === secondMode) {
            await firstLocked.promise
            queueMicrotask(() => releaseFirst.resolve())
          }
        },
      }

      let delPromise: ReturnType<typeof workStructureRepo.deleteGoal>
      let updPromise: ReturnType<typeof issuesService.update>
      if (deleteFirst) {
        delPromise = workStructureRepo.deleteGoal(
          TENANT_ID,
          PROJECT_ID,
          GOAL_ID,
          NOW,
          { clearIssues: true, actorUserId: 'usr_1' }
        )
        await firstLocked.promise
        updPromise = issuesService.update(ORG_ID, 'iss_1', {
          goalId: GOAL_ID,
          title: 'Updated while deleting',
        })
      } else {
        updPromise = issuesService.update(ORG_ID, 'iss_1', {
          goalId: GOAL_ID,
          title: 'Updated while deleting',
        })
        await firstLocked.promise
        delPromise = workStructureRepo.deleteGoal(
          TENANT_ID,
          PROJECT_ID,
          GOAL_ID,
          NOW,
          { clearIssues: true, actorUserId: 'usr_1' }
        )
      }

      const [del, upd] = await Promise.all([delPromise, updPromise])

      expect(del).toEqual({ status: 'deleted', clearedIssueCount: 1 })
      if (deleteFirst) {
        expect(upd.error?.code).toBe('projects/goal-not-found')
      } else {
        expect(upd.error).toBeNull()
      }
      expect(state.goals.get(GOAL_ID)?.deletedAt).toBe(NOW)
      expect(liveIssuesForGoal(GOAL_ID)).toEqual([])

      const log = state.locks.getLockLog()
      const byTx = new Map<number, string[]>()
      for (const entry of log) {
        const list = byTx.get(entry.txId) ?? []
        list.push(entry.resource)
        byTx.set(entry.txId, list)
      }
      for (const resources of byTx.values()) {
        const goalIdx = resources.findIndex((r) => r.startsWith('goal:'))
        const issueIdx = resources.findIndex((r) => r.startsWith('issue:'))
        if (goalIdx !== -1 && issueIdx !== -1) {
          expect(goalIdx).toBeLessThan(issueIdx)
        }
      }
    }
  })

  it('assignIssueStructure (bulk/move) + deleteGoal(clearIssues: true): safe in both orders with zero deadlocks', async () => {
    for (const deleteFirst of [true, false]) {
      state.goals.clear()
      state.issues.clear()
      state.events.length = 0
      state.locks = new RowLockManager()
      state.goals.set(GOAL_ID, makeGoal())
      state.issues.set('iss_1', makeIssue('iss_1', 1, { goalId: GOAL_ID }))
      state.issues.set('iss_2', makeIssue('iss_2', 2, { goalId: null }))

      const firstLocked = createDeferred()
      const releaseFirst = createDeferred()
      const firstMode: LockMode = deleteFirst ? 'update' : 'share'
      const secondMode: LockMode = deleteFirst ? 'share' : 'update'

      state.hooks = {
        onGoalLockAcquired: async ({ mode }) => {
          if (mode === firstMode) {
            firstLocked.resolve()
            await releaseFirst.promise
          }
        },
        onBeforeGoalLock: async ({ mode }) => {
          if (mode === secondMode) {
            await firstLocked.promise
            queueMicrotask(() => releaseFirst.resolve())
          }
        },
      }

      let delPromise: ReturnType<typeof workStructureRepo.deleteGoal>
      let assignPromise: ReturnType<typeof issuesService.assignIssueStructure>
      if (deleteFirst) {
        delPromise = workStructureRepo.deleteGoal(
          TENANT_ID,
          PROJECT_ID,
          GOAL_ID,
          NOW,
          { clearIssues: true }
        )
        await firstLocked.promise
        assignPromise = issuesService.assignIssueStructure(
          TENANT_ID,
          ['iss_2', 'iss_1'],
          { goalId: GOAL_ID },
          null,
          { projectId: PROJECT_ID }
        )
      } else {
        assignPromise = issuesService.assignIssueStructure(
          TENANT_ID,
          ['iss_2', 'iss_1'],
          { goalId: GOAL_ID },
          null,
          { projectId: PROJECT_ID }
        )
        await firstLocked.promise
        delPromise = workStructureRepo.deleteGoal(
          TENANT_ID,
          PROJECT_ID,
          GOAL_ID,
          NOW,
          { clearIssues: true }
        )
      }

      const [del, assign] = await Promise.all([delPromise, assignPromise])

      if (deleteFirst) {
        expect(del).toEqual({ status: 'deleted', clearedIssueCount: 1 })
        expect(assign.error?.code).toBe('projects/goal-not-found')
      } else {
        expect(assign.error).toBeNull()
        expect(del).toEqual({ status: 'deleted', clearedIssueCount: 2 })
      }
      expect(state.goals.get(GOAL_ID)?.deletedAt).toBe(NOW)
      expect(liveIssuesForGoal(GOAL_ID)).toEqual([])
    }
  })

  it('createIssueInTransaction (import adapter) and updateForIntegration both serialize against deleteGoal in both orders', async () => {
    const deleteLocked = createDeferred()
    const releaseDelete = createDeferred()
    state.hooks = {
      onGoalLockAcquired: async ({ mode }) => {
        if (mode === 'update') {
          deleteLocked.resolve()
          await releaseDelete.promise
        }
      },
      onBeforeGoalLock: async ({ mode }) => {
        if (mode === 'share') {
          await deleteLocked.promise
          queueMicrotask(() => releaseDelete.resolve())
        }
      },
    }

    const delPromise = workStructureRepo.deleteGoal(
      TENANT_ID,
      PROJECT_ID,
      GOAL_ID,
      NOW
    )
    await deleteLocked.promise
    const importPromise = issuesRepo.transaction((tx) =>
      issuesService.createIssueInTransaction(
        tx.transactionClient,
        {
          id: 'iss_imp_1',
          tenantId: TENANT_ID,
          projectId: PROJECT_ID,
          title: 'Imported',
          status: 'todo',
          workflowStateId: 'wfs_todo',
          typeKey: 'task',
          workItemTypeId: 'wit_task',
          goalId: GOAL_ID,
          priority: 'none',
          position: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
        { type: 'system' }
      )
    )

    const [delResult, impResult] = await Promise.allSettled([
      delPromise,
      importPromise,
    ])
    expect(delResult).toEqual({
      status: 'fulfilled',
      value: { status: 'deleted', clearedIssueCount: 0 },
    })
    expect(impResult.status).toBe('rejected')
    expect(liveIssuesForGoal(GOAL_ID)).toEqual([])

    state.goals.set(GOAL_ID, makeGoal())
    state.issues.clear()
    state.locks = new RowLockManager()
    const importShareLocked = createDeferred()
    const releaseImport = createDeferred()
    state.hooks = {
      onGoalLockAcquired: async ({ mode }) => {
        if (mode === 'share') {
          importShareLocked.resolve()
          await releaseImport.promise
        }
      },
      onBeforeGoalLock: async ({ mode }) => {
        if (mode === 'update') {
          await importShareLocked.promise
          queueMicrotask(() => releaseImport.resolve())
        }
      },
    }

    const importFirst = issuesRepo.transaction((tx) =>
      issuesService.createIssueInTransaction(
        tx.transactionClient,
        {
          id: 'iss_imp_2',
          tenantId: TENANT_ID,
          projectId: PROJECT_ID,
          title: 'Imported first',
          status: 'todo',
          workflowStateId: 'wfs_todo',
          typeKey: 'task',
          workItemTypeId: 'wit_task',
          goalId: GOAL_ID,
          priority: 'none',
          position: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
        { type: 'system' }
      )
    )
    await importShareLocked.promise
    const delAfterImport = workStructureRepo.deleteGoal(
      TENANT_ID,
      PROJECT_ID,
      GOAL_ID,
      NOW
    )
    const [importedRow, delAfterImportOutcome] = await Promise.all([
      importFirst,
      delAfterImport,
    ])
    expect(importedRow.goalId).toBe(GOAL_ID)
    expect(delAfterImportOutcome).toEqual({
      status: 'has-issues',
      issueCount: 1,
    })

    state.goals.set(GOAL_ID, makeGoal())
    state.issues.clear()
    state.issues.set('iss_sync', makeIssue('iss_sync', 2, { goalId: null }))
    state.locks = new RowLockManager()
    const shareLocked = createDeferred()
    const releaseSync = createDeferred()
    state.hooks = {
      onGoalLockAcquired: async ({ mode }) => {
        if (mode === 'share') {
          shareLocked.resolve()
          await releaseSync.promise
        }
      },
      onBeforeGoalLock: async ({ mode }) => {
        if (mode === 'update') {
          await shareLocked.promise
          queueMicrotask(() => releaseSync.resolve())
        }
      },
    }

    const syncUpdate = issuesRepo.updateForIntegration(TENANT_ID, 'iss_sync', {
      goalId: GOAL_ID,
      updatedAt: NOW,
    })
    await shareLocked.promise
    const delAfterSync = workStructureRepo.deleteGoal(
      TENANT_ID,
      PROJECT_ID,
      GOAL_ID,
      NOW
    )
    const [, delOutcome] = await Promise.all([syncUpdate, delAfterSync])
    expect(delOutcome).toEqual({ status: 'has-issues', issueCount: 1 })
    expect(state.issues.get('iss_sync')?.goalId).toBe(GOAL_ID)

    state.goals.set(GOAL_ID, makeGoal())
    state.issues.set('iss_sync_2', makeIssue('iss_sync_2', 3, { goalId: null }))
    state.issues.delete('iss_sync')
    state.locks = new RowLockManager()
    const delLockedSync = createDeferred()
    const releaseDelSync = createDeferred()
    state.hooks = {
      onGoalLockAcquired: async ({ mode }) => {
        if (mode === 'update') {
          delLockedSync.resolve()
          await releaseDelSync.promise
        }
      },
      onBeforeGoalLock: async ({ mode }) => {
        if (mode === 'share') {
          await delLockedSync.promise
          queueMicrotask(() => releaseDelSync.resolve())
        }
      },
    }
    const delBeforeSync = workStructureRepo.deleteGoal(
      TENANT_ID,
      PROJECT_ID,
      GOAL_ID,
      NOW
    )
    await delLockedSync.promise
    const syncAfterDel = issuesRepo.updateForIntegration(
      TENANT_ID,
      'iss_sync_2',
      {
        goalId: GOAL_ID,
        updatedAt: NOW,
      }
    )
    const [delSyncRes, syncRes] = await Promise.allSettled([
      delBeforeSync,
      syncAfterDel,
    ])
    expect(delSyncRes).toEqual({
      status: 'fulfilled',
      value: { status: 'deleted', clearedIssueCount: 0 },
    })
    expect(syncRes.status).toBe('rejected')
    expect(liveIssuesForGoal(GOAL_ID)).toEqual([])
  })
})
