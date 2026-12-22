import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  byIds: vi.fn(async (..._args: unknown[]): Promise<unknown[]> => []),
  issue: vi.fn(),
  run: vi.fn(),
  execution: vi.fn(),
  task: vi.fn(),
  transaction: vi.fn(),
  retrieve: vi.fn(),
  list: vi.fn(),
  listOpenForMetrics: vi.fn(),
  listRun: vi.fn(),
  reports: vi.fn(),
  accessRequests: vi.fn(),
  stageEvents: vi.fn(),
  recordStage: vi.fn(),
  startLookups: vi.fn(),
  findOpenRunByIssue: vi.fn(),
  reconcile: vi.fn(),
  reconcileOrphans: vi.fn(),
  endClosedRunExecutions: vi.fn(),
  endSessionDescendants: vi.fn(),
  findOpenByNativeRef: vi.fn(),
  resumeLostByNativeRef: vi.fn(),
  replaceWorkers: vi.fn(),
  diagnoseInvalidWorkers: vi.fn(),
  checkpoint: vi.fn(async () => undefined),
  resolveIssue: vi.fn(),
  milestones: vi.fn(async () => new Map()),
  attempts: vi.fn(async () => new Map()),
}))
vi.mock('../delivery/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../delivery/index.js')>()
  return {
    resolveEnabledTenant: mocks.resolve,
    createRunInTransaction: mocks.run,
    createExecutionInTransaction: mocks.execution,
    listExecutionStageEvents: mocks.stageEvents,
    readRunMilestones: mocks.milestones,
    readRunAttempts: mocks.attempts,
    countExecutionStageEvents: vi.fn(
      (_tx, _tenant, id) =>
        events.filter((event) => event.executionId === id).length
    ),
    recordDeliveryEvent: mocks.recordStage,
    isTerminalExecutionStatus: actual.isTerminalExecutionStatus,
    reconcileExpiredDelegateCommands: vi.fn(async () => []),
    expirePendingAccessRequests: actual.expirePendingAccessRequests,
  }
})
vi.mock('../plans/index.js', () => ({
  recordEndCheckpointSafely: mocks.checkpoint,
}))
vi.mock('../issues/index.js', () => ({
  createIssueInTransaction: mocks.issue,
  resolveIssue: mocks.resolveIssue,
  setIssueGoalIfMissing: async (tx: never, input: never) => {
    const actual = await vi.importActual<
      typeof import('../issues/issues.repository.js')
    >('../issues/issues.repository.js')
    return actual.setIssueGoalIfMissing(tx, input)
  },
}))
vi.mock('../issue-claims/index.js', () => ({
  claimIssue: vi.fn(async () => ({ claimId: 'iclm_1', created: true })),
  claimRefusal: () => null,
  releaseForExecutions: vi.fn(async () => 0),
  releaseLapsed: vi.fn(async () => ({ released: 0, restored: 0 })),
}))
vi.mock('../run-tasks/index.js', async (importOriginal) => ({
  serializeTaskWorkers: (
    await importOriginal<typeof import('../run-tasks/index.js')>()
  ).serializeTaskWorkers,
  createRunTaskInTransaction: mocks.task,
}))
const logged = vi.hoisted(() => ({ error: vi.fn() }))
vi.mock('../../platform/logger.js', () => ({
  getLogger: () => ({ error: logged.error, warn: vi.fn(), info: vi.fn() }),
}))
vi.mock('./agent-session.repository.js', async (importOriginal) => ({
  withAncestors: (
    await importOriginal<typeof import('./agent-session.repository.js')>()
  ).withAncestors,
  byIds: mocks.byIds,
  transaction: mocks.transaction,
  retrieve: mocks.retrieve,
  list: mocks.list,
  listOpenForMetrics: mocks.listOpenForMetrics,
  listRun: mocks.listRun,
  reports: mocks.reports,
  accessRequests: mocks.accessRequests,
  startLookups: mocks.startLookups,
  findOpenRunByIssue: mocks.findOpenRunByIssue,
  reconcile: mocks.reconcile,
  reconcileOrphans: mocks.reconcileOrphans,
  endClosedRunExecutions: mocks.endClosedRunExecutions,
  endSessionDescendants: mocks.endSessionDescendants,
  findOpenByNativeRef: mocks.findOpenByNativeRef,
  resumeLostByNativeRef: mocks.resumeLostByNativeRef,
  replaceTaskWorkers: mocks.replaceWorkers,
  diagnoseInvalidTaskWorkers: mocks.diagnoseInvalidWorkers,
}))
import * as service from './agent-session.service.js'
import type { SessionRow } from './agent-session.mapper.js'
import { mapSession, sessionTree } from './agent-session.mapper.js'
const timestamp = 1792800000n
function row(id = 'root', extra: Record<string, unknown> = {}): SessionRow {
  return {
    id,
    tenantId: 'tenant',
    runId: 'run',
    parentExecutionId: null,
    delegationDepth: 0,
    sessionTitle: 'Build API',
    sessionStage: 'implementing',
    sessionOutcome: null,
    sessionNote: null,
    sessionActivityText: null,
    sessionActivityKind: null,
    sessionActivitySource: null,
    sessionActivityTitle: null,
    sessionActivityAt: null,
    reportSummary: null,
    identitySources: {},
    harnessKey: null,
    harnessVersion: null,
    rawModelIdentifier: null,
    modelKey: null,
    rawReasoningEffort: null,
    reasoningEffort: null,
    role: 'implementer',
    status: 'running',
    startedAt: timestamp,
    createdAt: timestamp,
    lastServerActivityAt: timestamp,
    finishedAt: null,
    assignedTasks: [],
    run: {
      id: 'run',
      steps: [],
      projectId: 'project',
      issueId: 'issue',
      issue: { id: 'issue', identifier: 'PRJ-1', goalId: null },
    },
    ...extra,
  } as unknown as SessionRow
}
it('maps a child assignment to its own issue while retaining its Run', () => {
  const child = row('child', {
    assignedIssue: {
      id: 'issue-child',
      identifier: 'PRJ-2',
      title: 'Child task',
      goalId: null,
    },
    parentExecutionId: 'root',
    sessionTitle: 'Parent title',
  })
  const parent = row('root', { sessionTitle: 'Parent title' })
  expect(mapSession(child, 'root', Date.now(), null, [parent])).toMatchObject({
    issueId: 'issue-child',
    issueKey: 'PRJ-2',
    title: 'Child task',
    runId: 'run',
  })
})
it('exposes assignment titles and resolved runtime details for a delegated session', () => {
  const child = row('child', {
    task: { id: 'task', title: 'Implement API' },
    brief: { id: 'brief', title: 'API brief' },
    runtimeBinding: {
      provider: 'host',
      authority: 'external',
      harness: 'codex',
      model: 'resolved-model',
      reasoningEffort: 'high',
      accessMode: 'standard',
    },
  })
  expect(mapSession(child, 'root')).toMatchObject({
    assignment: {
      task: { id: 'task', title: 'Implement API' },
      brief: { id: 'brief', title: 'API brief' },
    },
    runtime: {
      provider: 'host',
      authority: 'external',
      accessMode: 'standard',
    },
    identity: {
      harness: { value: 'codex' },
      model: { value: 'resolved-model' },
      reasoningEffort: { value: 'high' },
    },
  })
})
it('tracks progress independently of server activity with a five minute threshold', () => {
  const now = Number(timestamp) * 1000 + 300_000
  expect(
    mapSession(
      row('root', { lastServerActivityAt: timestamp + 300n }),
      'root',
      now
    ).progressStatus
  ).toBe('no_progress')
  expect(
    mapSession(
      row('root', { lastSessionUpdateAt: timestamp + 1n }),
      'root',
      now
    ).progressStatus
  ).toBe('reported')
  expect(
    mapSession(
      row('root', {
        assignedTasks: [
          {
            id: 't',
            title: 'Work',
            status: 'pending',
            position: 0,
            updatedAt: timestamp + 1n,
          },
        ],
      }),
      'root',
      now
    ).progressStatus
  ).toBe('reported')
})
let rows: SessionRow[]
let events: {
  executionId: string
  metadata: { stage: string; sequence: number }
  occurredAt: bigint
}[]
const tx = {
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  project: { findFirst: vi.fn() },
  goal: { findFirst: vi.fn() },
  issue: { findFirst: vi.fn(), updateMany: vi.fn() },
  issueEvent: { create: vi.fn() },
  workflowState: { findFirst: vi.fn() },
  workItemType: { findFirst: vi.fn() },
  run: { update: vi.fn(), updateMany: vi.fn() },
  issueClaim: { updateMany: vi.fn() },
  execution: { update: vi.fn() },
  machine: { findMany: vi.fn(), findUnique: vi.fn() },
  executionRuntimeBinding: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  runtimeSessionBinding: { findMany: vi.fn() },
  executionRuntimeProjection: { findMany: vi.fn() },
  executionItem: { findMany: vi.fn() },
  runtimeEvent: { findMany: vi.fn() },
  runTask: {
    createMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  runTaskAttempt: { createMany: vi.fn(), updateMany: vi.fn() },
  delegationAccessRequest: { updateMany: vi.fn() },
}
afterEach(() => vi.unstubAllEnvs())

beforeEach(() => {
  vi.clearAllMocks()
  service.resetReconcileThrottle()
  tx.$queryRaw.mockResolvedValue([{ locked: true }])
  vi.spyOn(Date, 'now').mockReturnValue(Number(timestamp) * 1000)
  rows = []
  mocks.reconcile.mockResolvedValue([])
  mocks.reconcileOrphans.mockResolvedValue([])
  mocks.endClosedRunExecutions.mockResolvedValue([])
  mocks.endSessionDescendants.mockResolvedValue([])
  tx.machine.findMany.mockResolvedValue([])
  tx.machine.findUnique.mockImplementation(async ({ where }) => ({
    id: where.tenantId_id.id,
  }))
  // The same rule the repository query applies: newest open row for the ref.
  mocks.findOpenByNativeRef.mockImplementation(
    async (_tx: unknown, _tenant: string, nativeRef: string) =>
      ((await mocks.list()) as SessionRow[])
        .filter(
          (row) =>
            row.nativeRef === nativeRef &&
            row.finishedAt === null &&
            row.sessionOutcome === null &&
            !['completed', 'failed', 'cancelled', 'canceled'].includes(
              row.status
            )
        )
        .sort(
          (a, b) =>
            Number(
              (b.startedAt ?? b.createdAt) - (a.startedAt ?? a.createdAt)
            ) || b.id.localeCompare(a.id)
        )[0] ?? null
  )
  tx.runtimeSessionBinding.findMany.mockResolvedValue([])
  tx.executionRuntimeProjection.findMany.mockResolvedValue([])
  tx.executionItem.findMany.mockResolvedValue([])
  tx.runtimeEvent.findMany.mockResolvedValue([])
  events = []
  mocks.stageEvents.mockImplementation((_tx, _tenant, executionIds: string[]) =>
    events.filter((event) => executionIds.includes(event.executionId))
  )
  mocks.recordStage.mockImplementation((_tenant, input) => {
    events.push({
      executionId: input.executionId,
      metadata: input.metadata,
      occurredAt: BigInt(input.occurredAt),
    })
  })
  mocks.resolve.mockResolvedValue({ data: { id: 'tenant' }, error: null })
  mocks.replaceWorkers.mockResolvedValue(true)
  mocks.diagnoseInvalidWorkers.mockResolvedValue(null)
  tx.executionRuntimeBinding.updateMany.mockResolvedValue({ count: 0 })
  tx.delegationAccessRequest.updateMany.mockResolvedValue({ count: 0 })
  mocks.resolveIssue.mockResolvedValue({
    id: 'worker-issue',
    projectId: 'project',
    deletedAt: null,
    archivedAt: null,
  })
  mocks.transaction.mockImplementation((work) => work(tx))
  mocks.retrieve.mockImplementation(
    (_tx, _tenant, id) => rows.find((row) => row.id === id) ?? null
  )
  mocks.list.mockImplementation(() => rows)
  mocks.reports.mockResolvedValue([])
  mocks.accessRequests.mockResolvedValue([])
  mocks.listRun.mockImplementation((_tx, _tenant, runId) =>
    rows.filter((row) => row.runId === runId)
  )
  mocks.startLookups.mockImplementation((_tenant, input) => ({
    project: { id: 'project' },
    goal: input.goalId ? { id: input.goalId } : null,
    issue: input.issueKey ? { id: 'issue' } : null,
    state: { id: 'state', key: 'todo' },
    type: { id: 'type', key: 'task' },
  }))
  mocks.issue.mockResolvedValue({ id: 'issue' })
  mocks.findOpenRunByIssue.mockResolvedValue(null)
  mocks.run.mockResolvedValue({ id: 'run' })
  mocks.execution.mockImplementation((input) => {
    rows.push(row(input.id, input))
    return rows.at(-1)
  })
  mocks.task.mockImplementation((input) => {
    const session = rows.find((row) => row.id === input.assignedExecutionId)!
    session.assignedTasks.push(input)
    return input
  })
  tx.runTask.createMany.mockImplementation(({ data }) => {
    for (const task of data) {
      rows
        .find((row) => row.id === task.assignedExecutionId)!
        .assignedTasks.push(task)
    }
    return { count: data.length }
  })
  tx.runTaskAttempt.createMany.mockImplementation(({ data }) => ({
    count: data.length,
  }))
  tx.runTask.updateMany.mockResolvedValue({ count: 0 })
  tx.runTaskAttempt.updateMany.mockResolvedValue({ count: 0 })
  tx.project.findFirst.mockResolvedValue({ id: 'project' })
  tx.issue.findFirst.mockImplementation(({ where } = {}) =>
    where?.creatorActorId === 'agent-sessions:standing' ? null : { id: 'issue' }
  )
  tx.workflowState.findFirst.mockResolvedValue({ id: 'state', key: 'todo' })
  tx.workItemType.findFirst.mockResolvedValue({ id: 'type', key: 'task' })
  tx.execution.update.mockImplementation(({ where, data }) =>
    Object.assign(
      rows.find((row) => row.id === where.id)!,
      Object.fromEntries(
        Object.entries(data).filter(([, value]) => value !== undefined)
      )
    )
  )
  tx.runTask.update.mockImplementation(({ where, data }) => {
    const task = rows
      .flatMap((row) => row.assignedTasks)
      .find((task) => task.id === where.id)!
    Object.assign(task, data)
  })
  tx.runTask.deleteMany.mockImplementation(({ where }) => {
    const session = rows.find((row) => row.id === where.assignedExecutionId)!
    session.assignedTasks = session.assignedTasks.filter((task) =>
      where.id.notIn.includes(task.id)
    )
  })
})
describe('agent sessions', () => {
  it('links workers and an assigned issue without transferring task ownership', async () => {
    rows.push(row('root', { role: 'orchestrator' }))
    const result = await service.update('org', 'root', {
      tasks: [
        {
          title: 'Implement API',
          status: 'in_progress',
          issueId: 'worker-issue',
          workerExecutionIds: ['worker'],
        },
      ],
    })
    expect(result.error).toBeNull()
    expect(mocks.task).toHaveBeenCalledWith(
      expect.objectContaining({
        assignedExecutionId: 'root',
        issueId: 'worker-issue',
      }),
      tx
    )
    expect(mocks.replaceWorkers).toHaveBeenCalledWith(
      tx,
      'tenant',
      'run',
      'root',
      expect.any(String),
      ['worker'],
      timestamp
    )
    mocks.replaceWorkers.mockClear()
    await service.update('org', 'root', {
      tasks: [{ title: 'Implement API', status: 'done' }],
    })
    expect(mocks.replaceWorkers).not.toHaveBeenCalled()
    await service.update('org', 'root', {
      tasks: [
        { title: 'Implement API', status: 'done', workerExecutionIds: [] },
      ],
    })
    expect(mocks.replaceWorkers).toHaveBeenCalledWith(
      tx,
      'tenant',
      'run',
      'root',
      expect.any(String),
      [],
      timestamp
    )
  })
  it('rejects invalid worker links and issues outside the project', async () => {
    rows.push(row('root', { role: 'orchestrator' }))
    mocks.replaceWorkers.mockResolvedValueOnce(false)
    expect(
      (
        await service.update('org', 'root', {
          tasks: [
            {
              title: 'Implement API',
              status: 'pending',
              workerExecutionIds: ['foreign'],
            },
          ],
        })
      ).error
    ).toMatchObject({
      code: 'projects/invalid-request',
      param: 'tasks.workerExecutionIds',
      description: expect.stringContaining('direct child'),
    })
    mocks.resolveIssue.mockResolvedValueOnce({
      id: 'foreign',
      projectId: 'other-project',
    })
    expect(
      (
        await service.update('org', 'root', {
          tasks: [
            { title: 'Implement API', status: 'pending', issueId: 'foreign' },
          ],
        })
      ).error?.code
    ).toBe('projects/invalid-request')
  })
  it('rejects duplicate workers across tasks and non-orchestrator linking', async () => {
    rows.push(row('root', { role: 'orchestrator' }))
    expect(
      (
        await service.update('org', 'root', {
          tasks: ['API', 'UI'].map((title) => ({
            title,
            status: 'pending',
            workerExecutionIds: ['worker'],
          })),
        })
      ).error?.code
    ).toBe('projects/invalid-request')
    rows[0]!.role = 'implementer'
    expect(
      (
        await service.update('org', 'root', {
          tasks: [
            { title: 'API', status: 'pending', workerExecutionIds: ['worker'] },
          ],
        })
      ).error?.code
    ).toBe('projects/invalid-request')
  })
  it.each(['deletedAt', 'archivedAt'])(
    'rejects issues with %s set',
    async (field) => {
      rows.push(row('root', { role: 'orchestrator' }))
      mocks.resolveIssue.mockResolvedValueOnce({
        id: 'issue',
        projectId: 'project',
        [field]: timestamp,
      })
      expect(
        (
          await service.update('org', 'root', {
            tasks: [{ title: 'API', status: 'pending', issueId: 'issue' }],
          })
        ).error?.code
      ).toBe('projects/invalid-request')
    }
  )
  it('resolves a task issue identifier to its canonical id', async () => {
    rows.push(row('root', { role: 'orchestrator' }))
    expect(
      (
        await service.update('org', 'root', {
          tasks: [{ title: 'API', status: 'pending', issueId: 'PROJ-12' }],
        })
      ).error
    ).toBeNull()
    expect(mocks.resolveIssue).toHaveBeenCalledWith('tenant', 'PROJ-12')
    expect(mocks.task).toHaveBeenCalledWith(
      expect.objectContaining({ issueId: 'worker-issue' }),
      tx
    )
  })
  it('keeps the orchestrator tasks unchanged when a linked worker posts tasks', async () => {
    const task = {
      id: 'task',
      issueId: 'issue',
      title: 'API',
      status: 'pending',
      position: 0,
    }
    rows.push(
      row('root', { role: 'orchestrator', assignedTasks: [task] }),
      row('worker', { parentExecutionId: 'root', taskId: 'task' })
    )
    expect(
      (
        await service.update('org', 'worker', {
          tasks: [{ title: 'Worker todo', status: 'pending' }],
        })
      ).error
    ).toBeNull()
    expect(rows[0]!.assignedTasks).toEqual([task])
    expect(rows[1]!.assignedTasks.map((item) => item.title)).toEqual([
      'Worker todo',
    ])
  })
  it('rolls worker lifecycle onto its parent task without copying worker todos', () => {
    const task = {
      id: 'task',
      issueId: 'worker-issue',
      title: 'Implement API',
      status: 'in-progress',
      position: 0,
    }
    const parent = row('root', { assignedTasks: [task] })
    const worker = row('worker', {
      taskId: 'task',
      parentExecutionId: 'root',
      delegationDepth: 1,
      assignedIssueId: 'worker-issue',
      status: 'running',
      stepId: 'step',
      briefId: 'brief',
      assignedTasks: [{ ...task, id: 'worker-todo', title: 'Write tests' }],
    })
    const sessions = sessionTree([parent, worker])
    expect(sessions[0]!.tasks).toHaveLength(1)
    expect(sessions[0]!.tasks![0]).toMatchObject({
      workerStatus: 'running',
      workerExecutions: [
        {
          id: 'worker',
          issueId: 'worker-issue',
          stepId: 'step',
          briefId: 'brief',
        },
      ],
    })
    expect(sessions[0]!.children![0]!.tasks![0]!.title).toBe('Write tests')
    worker.status = 'completed'
    expect(sessionTree([parent, worker])[0]!.tasks![0]!.workerStatus).toBe(
      'completed'
    )
  })
  it('exposes the shared Run milestones on root and child sessions', async () => {
    rows.push(
      row('root'),
      row('child', { parentExecutionId: 'root', delegationDepth: 1 })
    )
    const milestones = [
      {
        kind: 'report-filed',
        at: 30,
        source: {
          type: 'execution-report',
          id: 'report',
          url: '/reports/report',
        },
      },
    ]
    mocks.milestones.mockResolvedValueOnce(new Map([['run', milestones]]))
    const result = await service.list('org', { state: 'all' })
    expect(result.data?.sessions[0]?.milestones).toEqual(milestones)
    expect(result.data?.sessions[0]?.children?.[0]?.milestones).toEqual(
      milestones
    )
    expect(mocks.milestones).toHaveBeenCalledWith('tenant', ['run'], tx)
  })
  it("lists only the session's own attempt from the Run's attempts", async () => {
    rows.push(row('root'))
    const attempts = [
      {
        issueId: 'issue',
        executionId: 'worker',
        number: 1,
        outcome: 'failed' as const,
        briefRevision: null,
        briefId: null,
      },
      {
        issueId: 'issue',
        executionId: 'root',
        number: 2,
        outcome: 'completed' as const,
        briefRevision: null,
        briefId: null,
      },
    ]
    mocks.attempts.mockResolvedValueOnce(new Map([['run', attempts]]))
    const result = await service.list('org', { state: 'all' })
    expect(result.data?.sessions[0]?.attempts).toEqual([
      {
        issueId: 'issue',
        executionId: 'root',
        number: 1,
        outcome: 'completed' as const,
        briefRevision: null,
        briefId: null,
      },
    ])
    expect(mocks.attempts).toHaveBeenCalledWith('tenant', ['run'], tx)
  })
  it('numbers attempts per Execution by its restarts, never sharing them with siblings', async () => {
    rows.push(
      row('root'),
      row('first', { parentExecutionId: 'root', briefId: 'brief-a' }),
      row('second', { parentExecutionId: 'root', briefId: 'brief-a' })
    )
    const attempts = [
      {
        issueId: 'issue',
        number: 1,
        outcome: 'failed' as const,
        executionId: 'first',
        briefId: 'brief-a',
        briefRevision: null,
      },
      {
        issueId: 'issue',
        number: 2,
        outcome: 'completed' as const,
        executionId: 'second',
        briefId: 'brief-a',
        briefRevision: null,
      },
    ]
    mocks.attempts.mockResolvedValueOnce(new Map([['run', attempts]]))
    const result = await service.list('org', { state: 'all' })
    const children = result.data?.sessions[0]?.children ?? []
    const first = children.find((child) => child.id === 'first')!
    const second = children.find((child) => child.id === 'second')!
    expect(result.data?.sessions[0]?.attempts).toEqual([])
    expect(
      service.executionAttempts(
        { ...first, runtime: { ...first.runtime!, attemptNumber: 3 } },
        attempts
      )
    ).toEqual([
      {
        issueId: 'issue',
        executionId: 'first',
        number: 1,
        outcome: null,
        briefRevision: null,
        briefId: 'brief-a',
      },
      {
        issueId: 'issue',
        executionId: 'first',
        number: 2,
        outcome: null,
        briefRevision: null,
        briefId: 'brief-a',
      },
      {
        issueId: 'issue',
        executionId: 'first',
        number: 3,
        outcome: 'failed' as const,
        briefRevision: null,
        briefId: 'brief-a',
      },
    ])
    expect(
      service.executionAttempts(
        { ...second, runtime: { ...second.runtime!, attemptNumber: 2 } },
        attempts
      )
    ).toEqual([
      {
        issueId: 'issue',
        executionId: 'second',
        number: 1,
        outcome: null,
        briefRevision: null,
        briefId: 'brief-a',
      },
      {
        issueId: 'issue',
        executionId: 'second',
        number: 2,
        outcome: 'completed' as const,
        briefRevision: null,
        briefId: 'brief-a',
      },
    ])
    expect(first.attempts?.map((attempt) => attempt.executionId)).toEqual([
      'first',
    ])
    expect(second.attempts?.map((attempt) => attempt.executionId)).toEqual([
      'second',
    ])
  })

  it('marks a silent telemetry observer as telemetry lost while server activity stays live', async () => {
    rows.push(row('root'))
    tx.runtimeSessionBinding.findMany.mockResolvedValue([
      {
        executionId: 'root',
        endedAt: null,
        observer: {
          stoppedAt: null,
          capabilitiesJson: [{ capability: 'turns', expected: true }],
          lastHeartbeatAt: timestamp - 301n,
        },
      },
    ])
    const result = await service.list('org', { state: 'all' })
    expect(result.data?.sessions[0]?.state).toBe('active')
    expect(result.data?.sessions[0]?.progressStatus).toBe('telemetry_lost')
  })
  it('allows a newly started observer time to send its first heartbeat', async () => {
    rows.push(row('root'))
    tx.runtimeSessionBinding.findMany.mockResolvedValue([
      {
        executionId: 'root',
        endedAt: null,
        observer: {
          stoppedAt: null,
          startedAt: timestamp,
          capabilitiesJson: [{ capability: 'turns', expected: true }],
          lastHeartbeatAt: null,
        },
      },
    ])
    const result = await service.list('org', { state: 'all' })
    expect(result.data?.sessions[0]?.progressStatus).toBe('reported')
  })
  it('keeps progress reported when any expected observer heartbeat is fresh', async () => {
    rows.push(row('root'))
    tx.runtimeSessionBinding.findMany.mockResolvedValue([
      {
        executionId: 'root',
        endedAt: null,
        observer: {
          stoppedAt: null,
          capabilitiesJson: [{ capability: 'turns', expected: true }],
          lastHeartbeatAt: timestamp - 301n,
        },
      },
      {
        executionId: 'root',
        endedAt: null,
        observer: {
          stoppedAt: null,
          capabilitiesJson: [{ capability: 'turns', expected: true }],
          lastHeartbeatAt: timestamp,
        },
      },
    ])
    const result = await service.list('org', { state: 'all' })
    expect(result.data?.sessions[0]?.progressStatus).toBe('reported')
  })
  it('never marks telemetry lost without an expected capability or after ending', async () => {
    rows.push(
      row('root'),
      row('ended', { sessionOutcome: 'completed', finishedAt: timestamp })
    )
    tx.runtimeSessionBinding.findMany.mockResolvedValue([
      {
        executionId: 'root',
        endedAt: null,
        observer: {
          stoppedAt: null,
          capabilitiesJson: [{ capability: 'turns', expected: false }],
          lastHeartbeatAt: timestamp - 301n,
        },
      },
      {
        executionId: 'ended',
        endedAt: null,
        observer: {
          stoppedAt: null,
          capabilitiesJson: [{ capability: 'turns', expected: true }],
          lastHeartbeatAt: timestamp - 301n,
        },
      },
    ])
    const result = await service.list('org', { state: 'all' })
    const byId = new Map(
      result.data?.sessions
        .flatMap((s) => [s, ...(s.children ?? [])])
        .map((s) => [s.id, s])
    )
    expect(byId.get('root')?.progressStatus).toBe('reported')
    expect(byId.get('ended')?.progressStatus).toBe('unknown')
  })
  it('reports no progress for a live execution with stale plan activity and unknown once idle', async () => {
    rows.push(
      row('root', {
        startedAt: timestamp - 600n,
        lastServerActivityAt: timestamp,
      }),
      row('idle', {
        startedAt: timestamp - 600n,
        lastServerActivityAt: timestamp - 180n,
      })
    )
    const result = await service.list('org', { state: 'all' })
    const byId = new Map(
      result.data?.sessions
        .flatMap((s) => [s, ...(s.children ?? [])])
        .map((s) => [s.id, s])
    )
    expect(byId.get('root')?.state).toBe('active')
    expect(byId.get('root')?.progressStatus).toBe('no_progress')
    expect(byId.get('idle')?.state).toBe('idle')
    expect(byId.get('idle')?.progressStatus).toBe('unknown')
  })
  it('records ordered stage transitions including loops and preserves them after ending', async () => {
    const started = await service.start('org', {
      title: 'Build API',
      projectKey: 'PRJ',
      stage: 'planning',
    })
    const id = started.data!.session.id
    await service.update('org', id, { stage: 'implementing' })
    await service.update('org', id, { stage: 'verifying' })
    await service.update('org', id, {
      stage: 'verifying',
      note: 'Still checking',
    })
    await service.update('org', id, { stage: 'implementing' })
    const ended = await service.end('org', id, {
      outcome: 'completed',
      summary: 'Done',
    })
    expect(ended.data?.stageHistory).toEqual(
      ['planning', 'implementing', 'verifying', 'implementing'].map(
        (stage) => ({
          stage,
          at: new Date(Number(timestamp) * 1000).toISOString(),
        })
      )
    )
    expect(tx.issueEvent.create).not.toHaveBeenCalled()
    expect(mocks.recordStage).toHaveBeenCalledWith(
      'tenant',
      expect.objectContaining({
        eventType: 'execution.stage-changed',
        runId: 'run',
        executionId: id,
        subjectType: 'execution',
        subjectId: id,
      }),
      tx
    )
    expect(
      (await service.list('org', { state: 'all' })).data?.sessions[0]
        ?.stageHistory
    ).toEqual(ended.data?.stageHistory)
  })
  it('root start keeps the statuses given with tasks', async () => {
    const result = await service.start('org', {
      projectKey: 'PRJ',
      title: 'Build API',
      tasks: [
        { title: 'Done step', status: 'done' },
        { title: 'Active step', status: 'in_progress' },
        { title: 'Later step', status: 'pending' },
      ],
    })
    expect(result.error).toBeNull()
    const rows = tx.runTask.createMany.mock.calls.at(-1)![0].data
    expect(rows.map((row: { status: string }) => row.status)).toEqual([
      'completed',
      'in-progress',
      'pending',
    ])
    expect(rows[0].completedAt).not.toBeNull()
    expect(rows[2].completedAt).toBeNull()
    expect(
      tx.runTaskAttempt.createMany.mock.calls
        .at(-1)![0]
        .data.map((row: { status: string }) => row.status)
    ).toEqual(['completed', 'in-progress', 'pending'])
  })
  it('records the launching person as the creator of the Run a session starts', async () => {
    await service.start(
      'org',
      { projectKey: 'PRJ', title: 'Build API' },
      null,
      undefined,
      'usr_launcher'
    )
    expect(mocks.run).toHaveBeenCalledWith(
      expect.objectContaining({ createdByUserId: 'usr_launcher' }),
      tx
    )
  })
  it.each([null, 'usr_original'])(
    'keeps the first creator when two sessions join a Run with creator %s',
    async (priorCreator) => {
      const run = {
        id: 'run',
        status: 'implementing',
        startedAt: timestamp,
        createdByUserId: priorCreator,
      }
      mocks.findOpenRunByIssue.mockResolvedValue(run)
      const writtenUsers: string[] = []
      tx.run.updateMany.mockImplementation(async ({ where, data }) => {
        if (where.createdByUserId !== run.createdByUserId) return { count: 0 }
        run.createdByUserId = data.createdByUserId
        writtenUsers.push(data.createdByUserId)
        return { count: 1 }
      })

      for (const creator of ['usr_first', 'usr_second']) {
        const started = await service.start(
          'org',
          { issueKey: 'PRJ-215', title: 'Build API', join: true },
          null,
          undefined,
          creator
        )
        expect(started.error).toBeNull()
        expect(started.data?.session.runId).toBe(run.id)
        expect(tx.run.updateMany).toHaveBeenCalledWith({
          where: {
            tenantId: 'tenant',
            id: run.id,
            createdByUserId: null,
            status: {
              notIn: expect.arrayContaining([
                'completed',
                'canceled',
                'failed',
              ]),
            },
          },
          data: { createdByUserId: creator },
        })
      }
      expect(mocks.run).not.toHaveBeenCalled()
      expect(writtenUsers).toEqual(priorCreator === null ? ['usr_first'] : [])
      expect(run.createdByUserId).toBe(priorCreator ?? 'usr_first')
    }
  )
  it('root start under a Goal creates a new issue, numbered run, execution and assigned tasks in one transaction', async () => {
    vi.stubEnv('PROJECTS_PUBLIC_URL', 'https://projects.example.test/')
    const result = await service.start('org', {
      projectKey: 'PRJ',
      goalId: 'goal_1',
      title: 'Build API',
      plan: ['Implement', 'Test'],
    })
    expect(result.error).toBeNull()
    expect(mocks.issue).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ title: 'Build API', projectId: 'project' }),
      { type: 'agent' }
    )
    expect(mocks.run).toHaveBeenCalledWith(
      expect.objectContaining({ issueId: 'issue' }),
      tx
    )
    expect(mocks.execution).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'running', delegationDepth: 0 }),
      tx
    )
    expect(tx.runTask.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          title: 'Implement',
          assignedExecutionId: result.data?.session.id,
        }),
        expect.objectContaining({
          title: 'Test',
          assignedExecutionId: result.data?.session.id,
        }),
      ]),
    })
    expect(tx.runTaskAttempt.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          runId: 'run',
          executionId: result.data?.session.id,
        }),
      ]),
    })
    expect(tx.runTaskAttempt.createMany.mock.calls[0]![0].data).toHaveLength(2)
    expect(mocks.transaction).toHaveBeenCalledOnce()
    expect(mocks.startLookups).toHaveBeenCalledBefore(mocks.transaction)
    expect(result.data?.session.tasks).toHaveLength(2)
    expect(result.data?.url).toBe(
      `https://projects.example.test/agents?session=${result.data?.session.id}`
    )
    expect(mocks.task).not.toHaveBeenCalled()
  })
  it('returns the root brief template and defaults standalone role to null', async () => {
    const result = await service.start('org', {
      title: 'Root',
      projectKey: 'PRJ',
    })
    const id = result.data!.session.id
    expect(result.data!.session.identity.role).toBeNull()
    expect(result.data!.workerBrief).toContain(
      `your session: {sessionId} (parent ${id}).`
    )
    expect(result.data!.workerBrief).toContain(
      'projects_session end (session="{sessionId}", outcome, summary, changedPaths)'
    )
    expect(result.data!.workerBrief.length).toBeLessThanOrEqual(600)
  })
  it.each([undefined, 'lead'])(
    'defaults root role on child start while preserving explicit role %s',
    async (role) => {
      const root = await service.start('org', {
        title: 'Root',
        projectKey: 'PRJ',
        identity: role ? { role } : undefined,
      })
      const id = root.data!.session.id
      const child = await service.start('org', {
        title: 'Worker',
        parent: { sessionId: id },
      })
      expect(child.data!.session.identity.role).toBe('implementer')
      expect((await service.retrieve('org', id)).data!.identity.role).toBe(
        role ?? 'orchestrator'
      )
      const childId = child.data!.session.id
      expect(child.data!.workerBrief)
        .toBe(`876 tracking — your session: ${childId} (parent ${id}).
Use projects_session update. Save the report with the execution.report workflow (execution="${childId}", bodyMarkdown, status="final", result), then projects_session end (session="${childId}", outcome, summary, changedPaths). No new Issue or session. Docs if assigned.
Without Projects access, return report for orchestrator to save, then:
876: OUTCOME=<completed|failed> CHANGED=<comma-separated paths> SUMMARY=<one line>`)
      expect(child.data!.workerBrief.length).toBeLessThanOrEqual(600)
    }
  )
  it('merges deduplicated changed paths into runtime configuration and returns them on retrieve', async () => {
    rows.push(
      row('root', {
        runtimeConfiguration: {
          other: { enabled: true },
          changedPaths: ['old'],
        },
      })
    )
    await service.end('org', 'root', {
      outcome: 'completed',
      summary: 'Done',
      changedPaths: ['a', 'a', 'b'],
    })
    expect(rows[0]!.runtimeConfiguration).toEqual({
      other: { enabled: true },
      changedPaths: ['a', 'b'],
    })
    expect((await service.retrieve('org', 'root')).data!.changedPaths).toEqual([
      'a',
      'b',
    ])
  })
  it('preserves runtime configuration when changed paths are omitted', async () => {
    rows.push(
      row('root', {
        runtimeConfiguration: { other: true, changedPaths: ['old'] },
      })
    )
    await service.end('org', 'root', { outcome: 'completed', summary: 'Done' })
    expect(rows[0]!.runtimeConfiguration).toEqual({
      other: true,
      changedPaths: ['old'],
    })
  })
  it('serves the latest report for each session with one batched lookup', async () => {
    rows.push(row('root'), row('child', { parentExecutionId: 'root' }))
    mocks.reports.mockResolvedValue([
      {
        id: 'partial',
        executionId: 'root',
        status: 'partial',
        result: null,
        title: 'Draft',
        submittedAt: timestamp + 20n,
      },
      {
        id: 'final',
        executionId: 'root',
        status: 'final',
        result: 'completed',
        title: 'Result',
        submittedAt: timestamp + 10n,
      },
    ])
    const result = await service.list('org', { state: 'all' })
    expect(mocks.reports).toHaveBeenCalledOnce()
    expect(mocks.reports).toHaveBeenCalledWith(tx, 'tenant', ['root', 'child'])
    expect(result.data?.sessions[0]?.report).toEqual({
      id: 'partial',
      status: 'partial',
      result: null,
      title: 'Draft',
      summary: null,
      submittedAt: new Date(Number(timestamp + 20n) * 1000).toISOString(),
    })
    expect(result.data?.sessions[0]?.children?.[0]?.report).toBeNull()
    expect((await service.retrieve('org', 'root')).data?.report?.id).toBe(
      'partial'
    )
  })
  it.each(['completed', 'failed', 'cancelled', 'handed_off'] as const)(
    'closes open assigned tasks when a session ends %s',
    async (outcome) => {
      rows.push(row('root'))
      await service.end('org', 'root', { outcome, summary: 'Done' })
      const status = outcome === 'completed' ? 'completed' : 'skipped'
      expect(tx.runTask.updateMany).toHaveBeenCalledWith({
        where: {
          tenantId: 'tenant',
          assignedExecutionId: 'root',
          status: { in: ['pending', 'in-progress', 'in_progress'] },
        },
        data: expect.objectContaining({ status }),
      })
      expect(tx.runTaskAttempt.updateMany).toHaveBeenCalledWith({
        where: {
          tenantId: 'tenant',
          runId: 'run',
          executionId: 'root',
          status: { in: ['pending', 'in-progress', 'in_progress'] },
        },
        data: expect.objectContaining({ status }),
      })
    }
  )
  it('stores a sanitized end reason on end', async () => {
    rows.push(row('root', { role: 'orchestrator' }))
    await service.end('org', 'root', {
      outcome: 'failed',
      summary: 'Stopped',
      endReason: 'usage-limit',
      endDetail: 'Limit hit sk-abcdefghijklmnopqrstuvwxyz123456',
    })
    const data = tx.execution.update.mock.calls.at(-1)![0].data
    expect(data.terminationReason).toMatch(/^usage-limit: Limit hit/)
    expect(data.terminationReason).not.toContain('sk-abcdefghijklmnop')
  })
  it('requires and persists acknowledgement of unfinished children', async () => {
    rows.push(
      row('root', { role: 'orchestrator' }),
      row('child', { parentExecutionId: 'root', delegationDepth: 1 })
    )
    const blocked = await service.end('org', 'root', {
      outcome: 'completed',
      summary: 'Done',
    })
    expect(blocked.error).toMatchObject({
      code: 'agent-sessions/unfinished-children',
      details: { children: [expect.objectContaining({ id: 'child' })] },
    })
    expect(tx.execution.update).not.toHaveBeenCalled()
    const acknowledgements = [{ childId: 'child', reason: 'Escalated' }]
    await service.end('org', 'root', {
      outcome: 'completed',
      summary: 'Done',
      acknowledgements,
    })
    expect(tx.execution.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          runtimeConfiguration: { acknowledgements },
        }),
      })
    )
  })
  it.each([
    [null, 'failed'],
    ['partial', 'handed_off'],
  ] as const)(
    'does not end a child completed with final report result %s',
    async (result, outcome) => {
      rows.push(
        row('root'),
        row('child', { parentExecutionId: 'root', delegationDepth: 1 })
      )
      mocks.reports.mockResolvedValue(
        result
          ? [
              {
                id: 'report',
                executionId: 'child',
                status: 'final',
                result,
                title: 'Result',
                submittedAt: timestamp,
              },
            ]
          : []
      )
      await service.end('org', 'child', {
        outcome: 'completed',
        summary: 'Done',
      })
      expect(tx.execution.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sessionOutcome: outcome }),
        })
      )
    }
  )
  it('does not complete a child when a newer partial report follows a completed report', async () => {
    rows.push(
      row('root'),
      row('child', { parentExecutionId: 'root', delegationDepth: 1 })
    )
    mocks.reports.mockResolvedValue([
      {
        id: 'new',
        executionId: 'child',
        status: 'partial',
        result: null,
        title: 'Working',
        submittedAt: timestamp + 1n,
      },
      {
        id: 'old',
        executionId: 'child',
        status: 'final',
        result: 'completed',
        title: 'Earlier',
        submittedAt: timestamp,
      },
    ])
    await service.end('org', 'child', { outcome: 'completed', summary: 'Done' })
    expect(tx.execution.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ sessionOutcome: 'failed' }),
      })
    )
  })
  it('preserves completed tasks when handing off after a partial final report', async () => {
    rows.push(row('root'))
    mocks.reports.mockResolvedValue([
      {
        id: 'report',
        executionId: 'root',
        status: 'final',
        result: 'partial',
        title: 'Result',
        submittedAt: timestamp,
      },
    ])
    const tasks = [{ status: 'completed' }, { status: 'in-progress' }]
    tx.runTask.updateMany.mockImplementation(({ where, data }) => {
      for (const task of tasks)
        if (where.status.in.includes(task.status)) task.status = data.status
    })
    await service.end('org', 'root', {
      outcome: 'handed_off',
      summary: 'Handed off',
    })
    expect(tasks.map((task) => task.status)).toEqual(['completed', 'skipped'])
  })
  it('starts a fresh run on an explicitly named issue without creating an issue', async () => {
    await service.start('org', {
      projectId: 'project',
      title: 'Existing work',
      issueKey: 'PRJ-1',
    })
    expect(mocks.issue).not.toHaveBeenCalled()
    expect(mocks.startLookups).toHaveBeenCalledWith(
      'tenant',
      expect.objectContaining({ issueKey: 'PRJ-1' })
    )
    expect(mocks.run).toHaveBeenCalledOnce()
  })
  it('nests a child on the parent run without creating an issue or run', async () => {
    rows.push(
      row('root'),
      row('parent', { parentExecutionId: 'root', delegationDepth: 1 })
    )
    const result = await service.start('org', {
      title: 'Worker',
      parent: { sessionId: 'parent' },
    })
    expect(result.data?.session).toMatchObject({
      parentId: 'parent',
      rootId: 'root',
      depth: 2,
      runId: 'run',
    })
    expect(mocks.issue).not.toHaveBeenCalled()
    expect(mocks.run).not.toHaveBeenCalled()
    expect(result.data!.workerBrief).toContain('(parent parent).')
    expect(result.data!.workerBrief).toContain(
      `the execution.report workflow (execution="${result.data!.session.id}"`
    )
  })
  it('replaces tasks and preserves ids by normalized title', async () => {
    const tasks = [
      { id: 'keep', title: '  Write   Tests ', status: 'pending', position: 0 },
      { id: 'remove', title: 'Old', status: 'pending', position: 1 },
    ]
    rows.push(row('root', { assignedTasks: tasks }))
    const result = await service.update('org', 'root', {
      tasks: [
        { title: 'write tests', status: 'done' },
        { title: 'Ship', status: 'in_progress' },
      ],
    })
    expect(result.data?.tasks).toEqual([
      expect.objectContaining({
        id: 'keep',
        title: 'write tests',
        status: 'done',
      }),
      expect.objectContaining({ title: 'Ship', status: 'in_progress' }),
    ])
    expect(result.data?.currentTask).toBe('Ship')
    expect(result.data?.taskCounts).toEqual({ total: 2, done: 1 })
  })
  it('keeps only the last active task in a replacement plan for that execution', async () => {
    rows.push(
      row('root', {
        assignedTasks: [
          { id: 'first', title: 'First', status: 'in-progress', position: 0 },
          { id: 'second', title: 'Second', status: 'pending', position: 1 },
        ],
      })
    )
    rows.push(
      row('other', {
        assignedTasks: [
          {
            id: 'other-task',
            title: 'Other',
            status: 'in-progress',
            position: 0,
          },
        ],
      })
    )
    const result = await service.update('org', 'root', {
      tasks: [
        { title: 'First', status: 'in_progress' },
        { title: 'Second', status: 'in_progress' },
      ],
    })
    expect(result.data?.tasks?.map((task) => task.status)).toEqual([
      'pending',
      'in_progress',
    ])
    expect(rows[1]!.assignedTasks[0]!.status).toBe('in-progress')
    expect(tx.runTaskAttempt.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          taskId: 'first',
          executionId: 'root',
        }),
        data: expect.objectContaining({ status: 'pending', startedAt: null }),
      })
    )
  })
  it('prefers a newly active task even when an old active task appears later', async () => {
    rows.push(
      row('root', {
        assignedTasks: [
          { id: 'first', title: 'First', status: 'pending', position: 0 },
          { id: 'second', title: 'Second', status: 'in-progress', position: 1 },
        ],
      })
    )
    const result = await service.update('org', 'root', {
      tasks: [
        { title: 'First', status: 'in_progress' },
        { title: 'Second', status: 'in_progress' },
      ],
    })
    expect(result.data?.tasks?.map((task) => task.status)).toEqual([
      'in_progress',
      'pending',
    ])
  })
  it('observed identity overwrites reported; reported never overwrites observed', async () => {
    rows.push(
      row('root', {
        harnessKey: 'reported',
        identitySources: { harness: 'reported' },
      })
    )
    await service.update('org', 'root', {
      identity: { harness: 'codex', source: 'observed' },
    })
    await service.update('org', 'root', {
      identity: { harness: 'other', model: 'model', source: 'reported' },
    })
    expect(rows[0]).toMatchObject({
      harnessKey: 'codex',
      rawModelIdentifier: 'model',
      identitySources: { harness: 'observed', model: 'reported' },
    })
  })
  it('refuses an identity write from a different native conversation on the same open execution', async () => {
    rows.push(
      row('root', {
        nativeRef: 'claude-code:primary',
        rawModelIdentifier: 'primary-model',
      })
    )
    const rejected = await service.update('org', 'root', {
      identity: { model: 'other-model', source: 'observed' },
      identityNativeRef: 'claude-code:secondary',
    })
    expect(rejected.error?.code).toBe('projects/invalid-request')
    expect(tx.execution.update).not.toHaveBeenCalled()
    expect(rows[0]?.rawModelIdentifier).toBe('primary-model')

    const allowed = await service.update('org', 'root', {
      identity: {
        model: 'primary-model',
        reasoningEffort: 'high',
        source: 'observed',
      },
      identityNativeRef: 'claude-code:primary',
    })
    expect(allowed.error).toBeNull()
    expect(tx.execution.update).toHaveBeenCalledOnce()
  })

  it('does not claim an unbound execution from a different managed process', async () => {
    rows.push(row('root', { nativeRef: null, runtimeBinding: { pid: 1234 } }))
    const rejected = await service.update('org', 'root', {
      identity: { model: 'secondary-model', source: 'observed' },
      identityNativeRef: 'claude-code:secondary',
      identityNativePid: 1235,
    })
    expect(rejected.error?.code).toBe('projects/invalid-request')
    expect(tx.execution.update).not.toHaveBeenCalled()
  })

  it('updates the session title from the first prompt without creating work', async () => {
    rows.push(row())
    const result = await service.update('org', 'root', {
      title: 'First prompt',
    })
    expect(result.data?.title).toBe('First prompt')
    expect(mocks.run).not.toHaveBeenCalled()
    expect(mocks.issue).not.toHaveBeenCalled()
  })
  it.each(['completed', 'failed', 'cancelled'] as const)(
    'ends with outcome %s and closes all executions on the root run',
    async (outcome) => {
      rows.push(
        row(),
        row('child', { parentExecutionId: 'root', delegationDepth: 1 })
      )
      const result = await service.end('org', 'root', {
        outcome,
        summary: 'Finished',
      })
      expect(result.data).toMatchObject({
        outcome,
        summary: 'Finished',
        state: 'ended',
      })
      expect(rows[0]?.status).toBe(outcome)
      expect(mocks.endClosedRunExecutions).toHaveBeenCalledWith(
        tx,
        'tenant',
        timestamp,
        'run'
      )
      expect(tx.run.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'completed' }),
        })
      )
    }
  )

  it('leaves the planning Run open for a new orchestrator after a handoff', async () => {
    rows.push(
      row('planner', { role: 'orchestrator', sessionStage: 'planning' })
    )
    mocks.endSessionDescendants.mockResolvedValueOnce(['planner-child'])
    const handedOff = await service.end('org', 'planner', {
      outcome: 'handed_off',
      summary: 'Ready for the new orchestrator',
    })
    expect(handedOff.data).toMatchObject({
      outcome: 'handed_off',
      state: 'ended',
    })
    expect(tx.run.update).not.toHaveBeenCalled()
    expect(mocks.endClosedRunExecutions).not.toHaveBeenCalled()
    expect(mocks.endSessionDescendants).toHaveBeenCalledWith(
      tx,
      'tenant',
      timestamp,
      'planner'
    )
    mocks.findOpenRunByIssue.mockResolvedValueOnce({
      id: 'run',
      status: 'planning',
      startedAt: timestamp,
    })
    const resumed = await service.start('org', {
      title: 'Continue the existing plan',
      issueKey: 'PRJ-1',
      stage: 'planning',
    })
    expect(resumed.data?.session.runId).toBe('run')
    expect(mocks.run).not.toHaveBeenCalled()
  })

  it('only cancels an unowned execution and leaves its run open', async () => {
    rows.push(row())
    tx.executionRuntimeBinding.findFirst.mockResolvedValueOnce({
      executionId: 'root',
    })
    const input = {
      outcome: 'cancelled',
      summary: 'Cancel',
      onlyUnowned: true,
    } as const
    expect((await service.end('org', 'root', input)).error?.code).toBe(
      'agent-sessions/runtime-owned'
    )
    expect(tx.execution.update).not.toHaveBeenCalled()

    tx.executionRuntimeBinding.findFirst.mockResolvedValueOnce(null)
    expect((await service.end('org', 'root', input)).data?.outcome).toBe(
      'cancelled'
    )
    expect(tx.run.update).not.toHaveBeenCalled()
  })
  it('refuses to cancel an execution named by a fresh observed process', async () => {
    rows.push(row())
    tx.executionRuntimeBinding.findFirst.mockResolvedValueOnce(null)
    tx.machine.findMany.mockResolvedValueOnce([
      { observedProcesses: [{ executionId: 'root' }] },
    ])

    const result = await service.end('org', 'root', {
      outcome: 'cancelled',
      summary: 'Cancel',
      onlyUnowned: true,
    })

    expect(result.error?.code).toBe('agent-sessions/runtime-owned')
    expect(tx.machine.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        retiredAt: null,
        lastHeartbeatAt: { gt: timestamp - 900n },
      },
      select: { id: true, observedProcesses: true },
    })
    expect(tx.execution.update).not.toHaveBeenCalled()
  })
  it('lists root trees and preserves all owned workers independent of their state', async () => {
    rows.push(
      row('live'),
      row('child', { parentExecutionId: 'live', delegationDepth: 1 }),
      row('ended', {
        runId: 'ended-run',
        finishedAt: timestamp,
        sessionOutcome: 'completed',
      })
    )
    expect(
      (await service.list('org')).data?.sessions.map((row) => row.id)
    ).toEqual(['live'])
    expect(
      (await service.list('org')).data?.sessions[0]?.children?.[0]?.id
    ).toBe('child')
    expect(
      (await service.list('org', { state: 'ended' })).data?.sessions.map(
        (row) => row.id
      )
    ).toEqual(['ended'])
    expect(
      (await service.list('org', { state: 'all', limit: 1 })).data?.sessions
    ).toHaveLength(1)
    expect((await service.retrieve('org', 'child')).data?.rootId).toBe('live')
  })
  it('uses the same liveness projection for the running metric and live tree', async () => {
    const binding = (status: string, heartbeatAt: bigint) => ({
      runtimeStatus: status,
      heartbeatAt,
      runtimeUpdatedAt: heartbeatAt,
      authority: 'projects',
    })
    rows.push(
      row('orchestrator', {
        role: 'orchestrator',
        assignedIssueId: null,
        runtimeBinding: binding('running', timestamp),
      }),
      row('worker', {
        parentExecutionId: 'orchestrator',
        delegationDepth: 1,
        assignedIssueId: 'issue-1',
        runtimeBinding: binding('running', timestamp),
      }),
      row('worker-2', {
        parentExecutionId: 'orchestrator',
        delegationDepth: 1,
        assignedIssueId: 'issue-2',
        runtimeBinding: binding('running', timestamp),
      }),
      row('worker-3', {
        parentExecutionId: 'orchestrator',
        delegationDepth: 1,
        assignedIssueId: 'issue-3',
        runtimeBinding: binding('running', timestamp),
      }),
      row('queued', {
        parentExecutionId: 'orchestrator',
        delegationDepth: 1,
        status: 'queued',
        runtimeBinding: binding('pending', timestamp),
      }),
      row('exited', {
        parentExecutionId: 'orchestrator',
        delegationDepth: 1,
        runtimeBinding: binding('exited', timestamp),
      }),
      row('stale', {
        parentExecutionId: 'orchestrator',
        delegationDepth: 1,
        runtimeBinding: binding('running', timestamp - 181n),
      })
    )
    mocks.listOpenForMetrics.mockResolvedValue(rows)
    const count = await service.countActiveAgentSessions({
      tenantId: 'tenant',
      now: Number(timestamp),
    })
    expect(count).toBe(4)
    expect(
      (
        await service.listActiveAgentSessions({
          tenantId: 'tenant',
          now: Number(timestamp),
        })
      ).map((execution) => execution.assignedIssueId)
    ).toEqual([null, 'issue-1', 'issue-2', 'issue-3'])
    const tree = (await service.list('org')).data!.sessions
    expect(tree.map((session) => session.id)).toEqual(['orchestrator'])
    expect(tree[0]!.children?.map((session) => session.id)).toContain('worker')
  })
  it('lists every live top-level session of one Run even when the oldest one ended (PROJ-261)', async () => {
    rows.push(
      row('dead-oldest', {
        startedAt: 1n,
        finishedAt: timestamp,
        sessionOutcome: 'cancelled',
      }),
      row('live-a', { startedAt: 2n }),
      row('live-b', { startedAt: 3n }),
      row('worker-b', { parentExecutionId: 'live-b', delegationDepth: 1 })
    )
    const listed = (await service.list('org')).data?.sessions ?? []
    expect(listed.map((session) => session.id).sort()).toEqual([
      'live-a',
      'live-b',
    ])
    expect(
      listed.find((session) => session.id === 'live-b')!.children
    ).toHaveLength(1)
  })
  it('retains the tree when a worker is live after its root ended or stalled', async () => {
    rows.push(
      row('ended', { finishedAt: timestamp, sessionOutcome: 'completed' }),
      row('worker', { parentExecutionId: 'ended', delegationDepth: 1 }),
      row('lost', { runId: 'other', lastServerActivityAt: timestamp - 900n }),
      row('fresh-child', {
        runId: 'other',
        parentExecutionId: 'lost',
        delegationDepth: 1,
      })
    )
    expect(
      (await service.list('org')).data?.sessions
        .map((session) => session.id)
        .sort()
    ).toEqual(['ended', 'lost'])
    expect(
      (await service.list('org', { state: 'all' })).data?.sessions
    ).toHaveLength(2)
  })
  it('nests a live worker under an orchestrator that ended before the listing window', async () => {
    rows.push(
      row('worker', {
        runId: 'run-2',
        parentExecutionId: 'orchestrator',
        delegationDepth: 1,
      })
    )
    mocks.byIds.mockImplementationOnce(async (...args: unknown[]) =>
      (args[2] as string[]).includes('orchestrator')
        ? [
            row('orchestrator', {
              finishedAt: timestamp - 100_000n,
              sessionOutcome: 'completed',
              role: 'orchestrator',
            }),
          ]
        : []
    )
    const sessions = (await service.list('org')).data?.sessions ?? []
    expect(sessions.map((session) => session.id)).toEqual(['orchestrator'])
    expect(sessions[0]?.children?.map((child) => child.id)).toEqual(['worker'])
  })
  it('reads never reconcile inside their read transaction', async () => {
    rows.push(row('a'))
    const log: string[] = []
    mocks.transaction.mockImplementation(async (work) => {
      log.push('open')
      try {
        return await work(tx)
      } finally {
        log.push('close')
      }
    })
    mocks.reconcileOrphans.mockImplementation(async () => {
      log.push('reconcile')
      return []
    })
    await service.list('org')
    await vi.waitFor(() => expect(mocks.reconcile).toHaveBeenCalledOnce())
    // The read's transaction closes before the reconcile opens its own.
    expect(log).toEqual(['open', 'close', 'open', 'reconcile', 'close'])
    mocks.reconcile.mockClear()
    await service.retrieve('org', 'a')
    expect(mocks.reconcile).not.toHaveBeenCalled()
  })
  it('reconciles a tenant once per 30 seconds', async () => {
    tx.$queryRaw.mockResolvedValue([{ locked: true }])
    await service.reconcileTenantIfDue('tenant')
    await service.reconcileTenantIfDue('tenant')
    expect(mocks.reconcile).toHaveBeenCalledOnce()
    vi.spyOn(Date, 'now').mockReturnValue(Number(timestamp) * 1000 + 31_000)
    await service.reconcileTenantIfDue('tenant')
    expect(mocks.reconcile).toHaveBeenCalledTimes(2)
  })
  it('logs a failed reconcile once and clears the throttle', async () => {
    logged.error.mockClear()
    mocks.transaction.mockRejectedValueOnce(new Error('connection reset'))
    expect(await service.reconcileTenantIfDue('tenant-fail')).toEqual([])
    expect(logged.error).toHaveBeenCalledOnce()
    expect(logged.error).toHaveBeenCalledWith(
      {
        tenantId: 'tenant-fail',
        error_name: 'Error',
        error_message: 'connection reset',
      },
      'agent-session-reconcile-failed'
    )
    // Throttle cleared: the next call retries instead of returning early.
    tx.$queryRaw.mockResolvedValue([{ locked: true }])
    await service.reconcileTenantIfDue('tenant-fail')
    expect(mocks.reconcile).toHaveBeenCalledOnce()
  })
  it('skips reconcile while another request holds the advisory lock', async () => {
    tx.$queryRaw.mockResolvedValue([{ locked: false }])
    await service.reconcileTenantIfDue('tenant')
    expect(mocks.reconcileOrphans).not.toHaveBeenCalled()
    expect(mocks.reconcile).not.toHaveBeenCalled()
    expect(mocks.checkpoint).not.toHaveBeenCalled()
  })
  it('ends orphaned sessions and writes their end checkpoints', async () => {
    tx.$queryRaw.mockResolvedValue([{ locked: true }])
    mocks.reconcileOrphans.mockResolvedValue(['orphan-1'])
    mocks.reconcile.mockResolvedValue(['stale-1', 'stale-2'])
    expect(await service.reconcileTenantIfDue('tenant')).toEqual([
      'orphan-1',
      'stale-1',
      'stale-2',
    ])
    expect(mocks.checkpoint).toHaveBeenCalledWith('tenant', [
      'orphan-1',
      'stale-1',
      'stale-2',
    ])
  })
  it('writes no checkpoint when nothing was auto-ended', async () => {
    tx.$queryRaw.mockResolvedValue([{ locked: true }])
    await service.reconcileTenantIfDue('tenant')
    expect(mocks.checkpoint).not.toHaveBeenCalled()
  })
  it('repairs missing parents, duplicate roots and cycles inside their own Run', () => {
    const sessions = sessionTree(
      [
        row('root'),
        row('orphan', { parentExecutionId: 'missing', delegationDepth: 1 }),
        row('unlinked', { delegationDepth: 1 }),
        row('duplicate-root'),
        row('cycle-a', { parentExecutionId: 'cycle-b', delegationDepth: 1 }),
        row('cycle-b', { parentExecutionId: 'cycle-a', delegationDepth: 2 }),
        row('cross-run', {
          runId: 'other',
          parentExecutionId: 'root',
          delegationDepth: 1,
        }),
      ],
      Number(timestamp) * 1000
    )
    // Every live top-level session is its own root. Equal start timestamps use
    // ids deterministically for the Run root that repairs missing parents.
    expect(sessions.map((session) => session.id).sort()).toEqual([
      'duplicate-root',
      'root',
    ])
    const byId = new Map(sessions.map((session) => [session.id, session]))
    expect(
      byId
        .get('duplicate-root')!
        .children?.map((child) => child.id)
        .sort()
    ).toEqual(['cycle-a', 'cycle-b', 'orphan', 'unlinked'])
    expect(
      byId
        .get('duplicate-root')!
        .children?.every((child) => child.rootId === 'duplicate-root')
    ).toBe(true)
    expect(byId.get('root')!.children?.map((child) => child.id)).toEqual([
      'cross-run',
    ])
  })
  it('keeps deep fan-out under one root and never surfaces a worker-only Run', () => {
    const sessions = sessionTree([
      row('root'),
      row('child', { parentExecutionId: 'root', delegationDepth: 1 }),
      row('grandchild', { parentExecutionId: 'child', delegationDepth: 2 }),
      row('unavailable-root', {
        runId: 'other',
        parentExecutionId: 'absent',
        delegationDepth: 1,
      }),
    ])
    expect(sessions.map((session) => session.id)).toEqual(['root'])
    expect(sessions[0]?.children?.[0]?.children?.[0]?.id).toBe('grandchild')
  })
  it('uses the Issue assignment for generic execution titles', () => {
    const generic = row('root', { sessionTitle: 'general-purpose' })
    generic.run.issue.title = 'Repair hierarchy'
    expect(sessionTree([generic])[0]?.title).toBe('Repair hierarchy')
  })
  it('titles hook-started work by its task, never by the harness', () => {
    const hooked = row('root', { sessionTitle: 'claude-code session' })
    hooked.run.issue.title = 'claude-code session'
    expect(sessionTree([hooked])[0]?.title).toBe('Untitled work')
    hooked.assignedTasks = [
      {
        ...hooked.assignedTasks[0],
        id: 't1',
        title: 'Ship it',
        status: 'completed',
        position: 1,
      },
      {
        ...hooked.assignedTasks[0],
        id: 't2',
        title: 'Fix the live card',
        status: 'pending',
        position: 2,
      },
    ] as typeof hooked.assignedTasks
    expect(sessionTree([hooked])[0]?.title).toBe('Fix the live card')
  })
  it('records activity on every successful update without relying on adapter headers', async () => {
    rows.push(row('root', { lastServerActivityAt: timestamp - 60n }))
    await service.update('org', 'root', {})
    expect(rows[0]?.lastServerActivityAt).toBe(timestamp)
  })
  it('rejects absent project, missing issue, excessive depth and ended updates', async () => {
    expect((await service.start('org', { title: 'Root' })).error?.code).toBe(
      'agent-sessions/project-required'
    )
    mocks.startLookups.mockResolvedValueOnce({
      project: { id: 'project' },
      goal: null,
      issue: null,
      state: { id: 'state', key: 'todo' },
      type: { id: 'type', key: 'task' },
    })
    expect(
      (
        await service.start('org', {
          title: 'Root',
          projectId: 'project',
          issueKey: 'PRJ-404',
        })
      ).error?.code
    ).toBe('agent-sessions/issue-not-found')
    rows.push(
      row('deep', { delegationDepth: 100 }),
      row('default-limit', { delegationDepth: 2 }),
      row('ended', { finishedAt: timestamp })
    )
    expect(
      (
        await service.start('org', {
          title: 'Child',
          parent: { sessionId: 'default-limit' },
        })
      ).error?.code
    ).toBe('agent-sessions/depth-exceeded')
    expect(
      (
        await service.start('org', {
          title: 'Child',
          parent: { sessionId: 'deep' },
        })
      ).error?.code
    ).toBe('agent-sessions/depth-exceeded')
    expect((await service.update('org', 'ended', {})).error?.code).toBe(
      'agent-sessions/ended'
    )
    expect((await service.retrieve('org', 'unknown')).error?.code).toBe(
      'agent-sessions/not-found'
    )
  })
})

describe('session activity', () => {
  it('overwrites one sanitized activity and maps it back', async () => {
    rows.push(row('root'))
    const result = await service.update('org', 'root', {
      activity: {
        text: 'Running tests\nwith token=abcdef123456 and https://u:p@x.test/a',
        kind: 'running',
        source: 'tool',
        title: 'Running the suite',
      },
    })
    expect(result.error).toBeNull()
    const stored = rows.find((entry) => entry.id === 'root')!
    expect(stored.sessionActivityText).not.toMatch(/abcdef123456|u:p@|\n/)
    expect(stored.sessionActivityText!.length).toBeLessThanOrEqual(120)
    expect(stored.sessionActivityKind).toBe('running')
    expect(stored.sessionActivityTitle).toBe('Running the suite')
    expect(mapSession(stored, 'root', Date.now()).activity).toMatchObject({
      kind: 'running',
      source: 'tool',
      title: 'Running the suite',
    })
    await service.update('org', 'root', {
      activity: { text: 'Reading plan.md', kind: 'reading', source: 'tool' },
    })
    expect(stored.sessionActivityText).toBe('Reading plan.md')
  })
  it('stores nothing for unusable text and maps no activity when absent', async () => {
    rows.push(row('root'))
    await service.update('org', 'root', {
      activity: { text: ' \n ', kind: 'thinking', source: 'tool' },
    })
    const stored = rows.find((entry) => entry.id === 'root')!
    expect(stored.sessionActivityText ?? null).toBeNull()
    expect(mapSession(stored, 'root', Date.now()).activity).toBeUndefined()
  })

  it('batches projection, item, and runtime event queries for 20 listed sessions in a fixed query count', async () => {
    const count = 20
    const sessionRows = Array.from({ length: count }, (_, idx) =>
      row(`exec-${idx}`, {
        runId: `run-${idx}`,
        run: {
          id: `run-${idx}`,
          projectId: 'project',
          issueId: `issue-${idx}`,
          title: `Task ${idx}`,
          issue: {
            id: `issue-${idx}`,
            identifier: `PRJ-${idx + 1}`,
            title: `Task ${idx}`,
            goalId: null,
          },
          steps: [],
        },
        lastServerActivityAt: timestamp + BigInt(idx),
      })
    )
    rows.push(...sessionRows)

    tx.executionRuntimeProjection.findMany.mockResolvedValue([
      {
        executionId: 'exec-0',
        tenantId: 'tenant',
        observerHealth: 'healthy',
        nativeSessionState: 'active',
        runtimeActivity: 'working',
        currentActivity: 'Editing',
        currentActivityAt: timestamp + 50n,
        coverageJson: null,
        lastRuntimeEventAt: timestamp + 50n,
        lastMcpActivityAt: null,
        quotaStateJson: null,
        openTurnId: 'turn-0',
        openTurnStartedAt: timestamp + 10n,
        approvalRequestedAt: null,
        approvalDecidedAt: null,
        quotaExhaustedAt: null,
        updatedAt: timestamp + 50n,
      },
      {
        executionId: 'exec-19',
        tenantId: 'tenant',
        observerHealth: 'degraded',
        nativeSessionState: 'awaiting-input',
        runtimeActivity: 'waiting',
        currentActivity: 'Awaiting reply',
        currentActivityAt: timestamp + 70n,
        coverageJson: null,
        lastRuntimeEventAt: timestamp + 70n,
        lastMcpActivityAt: null,
        quotaStateJson: null,
        openTurnId: null,
        openTurnStartedAt: null,
        approvalRequestedAt: null,
        approvalDecidedAt: null,
        quotaExhaustedAt: null,
        updatedAt: timestamp + 70n,
      },
    ])
    tx.executionItem.findMany.mockResolvedValue([
      {
        id: 'item-0',
        executionId: 'exec-0',
        kind: 'edit',
        title: 'Edit',
        status: 'in_progress',
        startedAt: timestamp + 40n,
        endedAt: null,
        safeAttributesJson: {
          toolName: 'Edit',
          commandCategory: 'editing',
          filePaths: ['src/index.ts'],
        },
        modelCall: { tokensIn: 120, tokensOut: 30, tokensCached: 10 },
      },
    ])
    tx.runtimeEvent.findMany.mockResolvedValue([
      {
        id: 'ev-0',
        executionId: 'exec-0',
        kind: 'tool.started',
        occurredAt: timestamp + 50n,
        receivedAt: timestamp + 50n,
        source: 'native-log',
        safeAttributesJson: null,
        archivedPayload: { safeAttributesJson: { provenance: 'stream' } },
      },
    ])

    const result = await service.list('org', { limit: 50 })

    expect(result.error).toBeNull()
    expect(result.data?.sessions).toHaveLength(20)
    expect(tx.executionRuntimeProjection.findMany).toHaveBeenCalledTimes(1)
    expect(tx.executionItem.findMany).toHaveBeenCalledTimes(1)
    expect(tx.runtimeEvent.findMany).toHaveBeenCalledTimes(1)
    expect(tx.runtimeSessionBinding.findMany).toHaveBeenCalledTimes(1)

    const expectedIds = sessionRows.map((entry) => entry.id)
    expect(tx.executionRuntimeProjection.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant', executionId: { in: expectedIds } },
      select: {
        executionId: true,
        observerHealth: true,
        nativeSessionState: true,
        currentActivity: true,
        currentActivityAt: true,
        lastRuntimeEventAt: true,
        lastMcpActivityAt: true,
        quotaStateJson: true,
        openTurnStartedAt: true,
        approvalRequestedAt: true,
        approvalDecidedAt: true,
        quotaExhaustedAt: true,
      },
    })
    expect(tx.executionItem.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant', executionId: { in: expectedIds } },
      select: {
        id: true,
        executionId: true,
        kind: true,
        title: true,
        status: true,
        startedAt: true,
        endedAt: true,
        safeAttributesJson: true,
        modelCall: {
          select: { tokensIn: true, tokensOut: true, tokensCached: true },
        },
      },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    })
    expect(tx.runtimeEvent.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant', executionId: { in: expectedIds } },
      select: {
        executionId: true,
        kind: true,
        occurredAt: true,
        receivedAt: true,
        source: true,
        safeAttributesJson: true,
        archivedPayload: { select: { safeAttributesJson: true } },
      },
      orderBy: [{ occurredAt: 'desc' }, { receivedAt: 'desc' }, { id: 'desc' }],
    })

    const first = result.data?.sessions.find((s) => s.id === 'exec-0')
    expect(first?.runtimeSummary).toMatchObject({
      source: 'stream',
      observerHealth: 'healthy',
      currentTool: { name: 'Edit', category: 'editing' },
      filesTouched: { count: 1, recent: ['src/index.ts'] },
      tokens: { in: 120, out: 30, cached: 10 },
    })

    const last = result.data?.sessions.find((s) => s.id === 'exec-19')
    expect(last?.runtimeSummary).toMatchObject({
      source: 'none',
      observerHealth: 'degraded',
      waiting: { reason: 'input', detail: 'Awaiting reply' },
    })

    const single = await service.retrieve('org', 'exec-0')
    expect(single.data?.runtimeSummary).toMatchObject({
      source: 'stream',
      observerHealth: 'healthy',
      currentTool: { name: 'Edit', category: 'editing' },
    })
  })

  it('attaches threadRef, runRef, and machineId to runtime binding on session start', async () => {
    tx.executionRuntimeBinding.findUnique.mockResolvedValueOnce(null)
    const result = await service.start('org', {
      title: 'T3 session',
      projectKey: 'PRJ',
      threadRef: 'thr_start',
      runRef: 'turn_start',
      machineId: 'mach_start',
      identity: { harness: 'codex', model: 'gpt-5', source: 'reported' },
    })
    expect(result.error).toBeNull()
    expect(tx.executionRuntimeBinding.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        provider: 't3',
        threadRef: 'thr_start',
        runRef: 'turn_start',
        machineId: 'mach_start',
      }),
    })
  })

  it('marks provider t3 from t3Thread ancestry and drops unknown machineId to avoid FK failure', async () => {
    tx.machine.findUnique.mockResolvedValueOnce(null)
    tx.executionRuntimeBinding.findUnique.mockResolvedValueOnce(null)
    const result = await service.start('org', {
      title: 'Observed T3 ancestor session',
      projectKey: 'PRJ',
      t3Thread: true,
      machineId: 'mach_unenrolled',
      identity: { harness: 'claude-code', source: 'reported' },
    })
    expect(result.error).toBeNull()
    expect(tx.machine.findUnique).toHaveBeenCalledWith({
      where: {
        tenantId_id: { tenantId: 'tenant', id: 'mach_unenrolled' },
      },
      select: { id: true },
    })
    expect(tx.executionRuntimeBinding.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        provider: 't3',
        machineId: null,
        threadRef: null,
      }),
    })
  })

  it('does not create a local runtime binding when only machineId is supplied on start', async () => {
    const result = await service.start('org', {
      title: 'Orchestrator without process observer',
      projectKey: 'PRJ',
      machineId: 'mach_only',
      identity: { harness: 'antigravity', source: 'observed' },
    })
    expect(result.error).toBeNull()
    expect(tx.executionRuntimeBinding.create).not.toHaveBeenCalled()
    expect(tx.executionRuntimeBinding.update).not.toHaveBeenCalled()
  })

  it('starts a session with only issueKey and joins an active run on that issue instead of creating a second run', async () => {
    mocks.findOpenRunByIssue.mockResolvedValue({
      id: 'run_existing',
      status: 'planning',
      startedAt: timestamp - 50n,
    })
    rows.push(row('prior-other', { id: 'exec_prior', runId: 'run_existing' }))
    const result = await service.start('org', {
      title: 'Follow-up on existing issue',
      issueKey: 'PRJ-1',
    })
    expect(result.error).toBeNull()
    expect(mocks.startLookups).toHaveBeenCalledWith(
      'tenant',
      expect.objectContaining({ issueKey: 'PRJ-1' })
    )
    expect(mocks.run).not.toHaveBeenCalled()
    expect(mocks.execution).toHaveBeenCalledWith(
      expect.objectContaining({ runId: 'run_existing' }),
      tx
    )
    expect(result.data?.session.runId).toBe('run_existing')
  })

  it('records the caller and a display name as the owner of the Issue claim a session start makes', async () => {
    const result = await service.start(
      'org',
      { title: 'Claimed work', issueKey: 'PRJ-1', holderName: 'Ada Lovelace' },
      'user_ada'
    )
    expect(result.error).toBeNull()
    const claims = await import('../issue-claims/index.js')
    expect(claims.claimIssue).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        ownerUserId: 'user_ada',
        ownerName: 'Ada Lovelace',
      })
    )
  })

  it('gives an existing Issue the requested Goal only when it has none', async () => {
    mocks.startLookups.mockResolvedValueOnce({
      project: { id: 'project' },
      goal: { id: 'goal_1' },
      issue: { id: 'issue' },
      state: null,
      type: null,
    })
    const result = await service.start('org', {
      title: 'Orchestrate',
      issueKey: 'PRJ-1',
      goalId: 'goal-key',
    })
    expect(result.error).toBeNull()
    expect(tx.issue.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant', id: 'issue', goalId: null },
      data: { goalId: 'goal_1' },
    })
  })

  it('returns issue-not-found rather than project-required when only an unknown issueKey is passed', async () => {
    mocks.startLookups.mockResolvedValueOnce({
      project: null,
      goal: null,
      issue: null,
      state: null,
      type: null,
    })
    const result = await service.start('org', {
      title: 'Missing issue',
      issueKey: 'PRJ-404',
    })
    expect(result.error?.code).toBe('agent-sessions/issue-not-found')
  })

  it('filters list by parentId and includes ended children when state is all or ended', async () => {
    rows.push(
      row('root'),
      row('child-live', { parentExecutionId: 'root', delegationDepth: 1 }),
      row('child-ended', {
        parentExecutionId: 'root',
        delegationDepth: 1,
        status: 'failed',
        sessionOutcome: 'failed',
        finishedAt: timestamp,
      }),
      row('grandchild', {
        parentExecutionId: 'child-live',
        delegationDepth: 2,
      })
    )
    const liveOnly = await service.list('org', { parentId: 'root' })
    expect(liveOnly.data?.sessions.map((s) => s.id)).toEqual(['child-live'])

    const allChildren = await service.list('org', {
      parentId: 'root',
      state: 'all',
    })
    expect(allChildren.data?.sessions.map((s) => s.id).sort()).toEqual([
      'child-ended',
      'child-live',
    ])

    const endedOnly = await service.list('org', {
      parentId: 'root',
      state: 'ended',
    })
    expect(endedOnly.data?.sessions.map((s) => s.id)).toEqual(['child-ended'])
  })

  it('keeps an orchestrator without process observer alive when a child fails startup_failed', async () => {
    const started = await service.start('org', {
      title: 'Live orchestrator',
      projectKey: 'PRJ',
      machineId: 'mach_orch',
      identity: {
        harness: 'antigravity',
        role: 'orchestrator',
        source: 'observed',
      },
    })
    expect(started.error).toBeNull()
    const parentId = started.data!.session.id
    rows.push(
      row('child_crash', {
        parentExecutionId: parentId,
        delegationDepth: 1,
        status: 'failed',
        sessionOutcome: 'failed',
        finishedAt: timestamp,
        runtimeBinding: {
          provider: '876-daemon',
          authority: 'observed',
          runtimeStatus: 'startup_failed',
          heartbeatAt: null,
          pid: null,
        },
      })
    )
    const updated = await service.update('org', parentId, {
      stage: 'verifying',
      note: 'handling child crash',
    })
    expect(updated.error).toBeNull()
    expect(updated.data?.state).toBe('active')
  })

  describe('unplanned hook sessions', () => {
    let standing: { id: string } | null
    beforeEach(() => {
      standing = null
      tx.issue.findFirst.mockImplementation(({ where }) =>
        where.creatorActorId === 'agent-sessions:standing'
          ? standing
          : { id: 'issue' }
      )
      mocks.issue.mockImplementation((_tx, _params, actor) => {
        if (actor.id === 'agent-sessions:standing')
          standing = { id: 'standing' }
        return { id: standing?.id ?? 'issue-new' }
      })
      mocks.findOpenRunByIssue.mockImplementation((_tx, _t, issueId) =>
        issueId === 'standing'
          ? { id: 'run-standing', status: 'implementing', startedAt: 1n }
          : null
      )
    })

    it('shares one standing Issue and Run across unplanned starts', async () => {
      const first = await service.start('org', {
        title: 'Claude Code session',
        projectKey: 'PRJ',
        unplanned: true,
        nativeRef: 'claude-code:a',
      })
      const second = await service.start('org', {
        title: 'Claude Code session',
        projectKey: 'PRJ',
        unplanned: true,
        nativeRef: 'claude-code:b',
      })
      expect(first.error).toBeNull()
      expect(second.error).toBeNull()
      expect(mocks.issue).toHaveBeenCalledTimes(1)
      expect(mocks.issue).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          title: 'Agent sessions without an Issue',
        }),
        { type: 'agent', id: 'agent-sessions:standing' }
      )
      expect(mocks.run).toHaveBeenCalledTimes(1)
      expect(
        tx.$executeRaw.mock.calls.filter(
          ([, key]) => key === 'standing-issue:tenant:project'
        )
      ).toHaveLength(2)
    })

    it('joins the standing Issue when a start names neither an Issue nor a Goal', async () => {
      const result = await service.start('org', {
        title: 'Investigate a failed release build',
        projectKey: 'PRJ',
      })
      expect(result.error).toBeNull()
      expect(mocks.issue).toHaveBeenCalledTimes(1)
      expect(mocks.issue).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ title: 'Agent sessions without an Issue' }),
        { type: 'agent', id: 'agent-sessions:standing' }
      )
    })

    it('reuses the standing Issue for later starts that name no work', async () => {
      standing = { id: 'standing' }
      const result = await service.start('org', {
        title: 'Retry after the quota reset',
        projectKey: 'PRJ',
      })
      expect(result.error).toBeNull()
      expect(mocks.issue).not.toHaveBeenCalled()
    })

    it('moves the live unplanned session to the real Issue without a duplicate', async () => {
      rows.push(
        row('unplanned', {
          nativeRef: 'claude-code:a',
          runId: 'run-standing',
          run: {
            id: 'run-standing',
            steps: [],
            projectId: 'project',
            issueId: 'standing',
            issue: { id: 'standing', identifier: 'PRJ-1', goalId: null },
          },
        })
      )
      standing = { id: 'standing' }
      tx.issue.findFirst.mockImplementation(({ where }) =>
        where.creatorActorId === 'agent-sessions:standing'
          ? where.id === 'standing' || !where.id
            ? standing
            : null
          : { id: 'issue' }
      )
      const result = await service.start('org', {
        title: 'Real work',
        issueKey: 'PRJ-9',
        nativeRef: 'claude-code:a',
      })
      expect(result.error).toBeNull()
      expect(result.data?.session.id).toBe('unplanned')
      expect(mocks.execution).not.toHaveBeenCalled()
      expect(tx.execution.update).toHaveBeenCalledWith({
        where: { id: 'unplanned' },
        data: expect.objectContaining({ sessionTitle: 'Real work' }),
      })
      expect(rows.filter((r) => r.finishedAt === null)).toHaveLength(1)
    })
  })

  describe('rebinding and Issue choice', () => {
    it('moves an open session to the Issue a later start names, with its title and tasks (defect F)', async () => {
      rows.push(
        row('hooked', {
          nativeRef: 'claude-code:o',
          runId: 'run-other',
          run: {
            id: 'run-other',
            steps: [],
            projectId: 'project',
            issueId: 'other',
            issue: { id: 'other', identifier: 'INV-235', goalId: null },
          },
        })
      )
      mocks.findOpenRunByIssue.mockResolvedValue({
        id: 'run-215',
        status: 'implementing',
        startedAt: 1n,
      })
      const result = await service.start('org', {
        title: 'Fleet board',
        issueKey: 'PRJ-215',
        nativeRef: 'claude-code:o',
        identity: { role: 'orchestrator', source: 'reported' },
        tasks: [{ title: 'Fix the live view', status: 'in_progress' }],
      })
      expect(result.error).toBeNull()
      expect(mocks.execution).not.toHaveBeenCalled()
      expect(tx.execution.update).toHaveBeenCalledWith({
        where: { id: 'hooked' },
        data: expect.objectContaining({
          runId: 'run-215',
          sessionTitle: 'Fleet board',
        }),
      })
      const claims = await import('../issue-claims/index.js')
      expect(claims.releaseForExecutions).toHaveBeenCalledWith(
        tx,
        'tenant',
        ['hooked'],
        'moved',
        expect.any(BigInt)
      )
      // The claim on the new Issue goes through the same claim rules as a fresh start.
      expect(claims.claimIssue).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ executionId: 'hooked' })
      )
    })

    it('never moves a worker delegated on a Brief when it names an Issue', async () => {
      tx.issue.findFirst.mockResolvedValue(null)
      rows.push(
        row('worker', {
          nativeRef: 'claude-code:w',
          briefId: 'brief',
          runId: 'run-brief',
          run: {
            id: 'run-brief',
            steps: [],
            projectId: 'project',
            issueId: 'other',
            issue: { id: 'other', identifier: 'INV-1', goalId: null },
          },
        })
      )
      await service.start('org', {
        title: 'x',
        issueKey: 'PRJ-215',
        nativeRef: 'claude-code:w',
      })
      expect(tx.execution.update).not.toHaveBeenCalledWith({
        where: { id: 'worker' },
        data: expect.objectContaining({ runId: expect.any(String) }),
      })
    })

    it('starts with a project and no Issue in that project, never on another project (defect D)', async () => {
      tx.issue.findFirst.mockResolvedValue(null)
      const result = await service.start('org', {
        title: 'Storage work',
        projectKey: 'STO',
        nativeRef: 'claude-code:s',
      })
      expect(result.error).toBeNull()
      expect(mocks.issue).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          projectId: 'project',
          title: 'Agent sessions without an Issue',
        }),
        { type: 'agent', id: 'agent-sessions:standing' }
      )
      // Every Issue lookup the start made is scoped to the project it was given.
      for (const [args] of tx.issue.findFirst.mock.calls)
        expect(args.where.projectId ?? 'project').toBe('project')
    })

    it('refuses a start that names neither a project nor an Issue', async () => {
      const result = await service.start('org', { title: 'Lost' })
      expect(result.error?.code).toBe('agent-sessions/project-required')
      expect(mocks.issue).not.toHaveBeenCalled()
    })
  })

  describe('lost sessions and parents', () => {
    const ended = (id: string, nativeRef: string) =>
      row(id, {
        nativeRef,
        status: 'cancelled',
        sessionOutcome: 'cancelled',
        finishedAt: timestamp,
        terminationReason: 'lost: No process and no heartbeat for 15 minutes.',
      })
    beforeEach(() => {
      mocks.resumeLostByNativeRef.mockImplementation(
        async (_tx: unknown, _tenant: string, nativeRef: string) => {
          const lost = rows.find(
            (item) => item.nativeRef === nativeRef && item.finishedAt !== null
          )
          if (!lost) return false
          Object.assign(lost, {
            status: 'running',
            sessionOutcome: null,
            finishedAt: null,
          })
          return true
        }
      )
    })

    it('reopens the lost session of a native ref instead of starting another', async () => {
      rows.push(ended('lost', 'claude-code:l'))
      const result = await service.start('org', {
        title: 'Claude Code session',
        projectKey: 'PRJ',
        unplanned: true,
        nativeRef: 'claude-code:l',
      })
      expect(result.error).toBeNull()
      expect(result.data?.session.id).toBe('lost')
      expect(mocks.execution).not.toHaveBeenCalled()
    })

    it('reopens a lost parent named by its native ref', async () => {
      rows.push(ended('lost-parent', 'claude-code:p'))
      const result = await service.start('org', {
        title: 'Child work',
        issueKey: 'PRJ-9',
        nativeRef: 'codex:c',
        parent: { nativeRef: 'claude-code:p' },
      })
      expect(result.error).toBeNull()
      expect(mocks.execution).toHaveBeenCalledOnce()
      expect(mocks.execution.mock.calls[0]![0]).toMatchObject({
        parentExecutionId: 'lost-parent',
      })
    })

    it("puts an unknown parent on the standing Issue, never on the child's Issue", async () => {
      tx.issue.findFirst.mockImplementation(({ where }) =>
        where.creatorActorId === 'agent-sessions:standing'
          ? { id: 'standing' }
          : { id: 'issue' }
      )
      const result = await service.start('org', {
        title: 'Child work',
        issueKey: 'PRJ-9',
        nativeRef: 'codex:c',
        parent: { nativeRef: 'claude-code:unknown' },
      })
      expect(result.error).toBeNull()
      expect(mocks.findOpenRunByIssue).toHaveBeenCalledWith(
        tx,
        'tenant',
        'standing'
      )
      expect(mocks.findOpenRunByIssue).not.toHaveBeenCalledWith(
        tx,
        'tenant',
        'issue'
      )
    })
  })

  describe('bounded live listing (defect E)', () => {
    it('loads only open and recently ended rows, never the whole history', async () => {
      await service.list('org', {})
      const since = mocks.list.mock.calls.at(-1)![2] as bigint
      expect(since).toBe(timestamp - 24n * 60n * 60n)
    })

    it('lists ended history without a window but capped by the repository', async () => {
      await service.list('org', { state: 'ended' })
      expect(mocks.list.mock.calls.at(-1)![2]).toBeUndefined()
    })
  })

  it('re-registers a child session as an orchestrator on its own Issue (PROJ-220)', async () => {
    rows.push(
      row('parent', { role: 'orchestrator' }),
      row('wrong-child', {
        role: 'implementer',
        nativeRef: 'claude-code:wrong',
        parentExecutionId: 'parent',
        delegationDepth: 1,
      }),
      row('grandchild', {
        role: 'implementer',
        parentExecutionId: 'wrong-child',
        delegationDepth: 2,
      })
    )
    const result = await service.start('org', {
      title: 'Own orchestration',
      issueKey: 'PRJ-9',
      nativeRef: 'claude-code:wrong',
      identity: { role: 'orchestrator', source: 'observed' },
    })
    expect(result.error).toBeNull()
    expect(result.data?.session.id).toBe('wrong-child')
    expect(mocks.execution).not.toHaveBeenCalled()
    expect(tx.execution.update).toHaveBeenCalledWith({
      where: { id: 'wrong-child' },
      data: expect.objectContaining({
        parentExecutionId: null,
        runId: 'run',
        sessionTitle: 'Own orchestration',
      }),
    })
    // Its own children keep pointing at it: nothing rewrites them.
    expect(tx.execution.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'grandchild' } })
    )
    expect(rows.find((r) => r.id === 'grandchild')?.parentExecutionId).toBe(
      'wrong-child'
    )
  })

  it('keeps a Brief-bound worker under its orchestrator when it claims the orchestrator role (PROJ-220)', async () => {
    rows.push(
      row('parent', { role: 'orchestrator' }),
      row('briefed-child', {
        role: 'implementer',
        nativeRef: 'claude-code:briefed',
        parentExecutionId: 'parent',
        delegationDepth: 1,
        briefId: 'impbrf_1',
      })
    )
    const result = await service.start('org', {
      title: 'Escape attempt',
      issueKey: 'PRJ-9',
      nativeRef: 'claude-code:briefed',
      identity: { role: 'orchestrator', source: 'observed' },
    })
    expect(result.error).toBeNull()
    expect(tx.execution.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'briefed-child' },
        data: expect.objectContaining({ parentExecutionId: null }),
      })
    )
  })

  it('records identity and refreshes server activity + observed heartbeat when resuming by nativeRef', async () => {
    rows.push(
      row('resumed', {
        nativeRef: 'claude-code:session-1',
        harnessKey: null,
        rawModelIdentifier: null,
        lastServerActivityAt: timestamp - 500n,
        runtimeBinding: {
          provider: 'local',
          authority: 'observed',
          harness: null,
          model: null,
          reasoningEffort: null,
          accessMode: null,
          threadRef: null,
          runRef: null,
          machineId: null,
          pid: null,
          runtimeStatus: 'connected',
          heartbeatAt: timestamp - 500n,
          runtimeUpdatedAt: timestamp - 500n,
          metadata: null,
        },
      })
    )
    const started = await service.start('org', {
      title: 'MCP resume',
      nativeRef: 'claude-code:session-1',
      identity: {
        harness: 'claude-code',
        model: 'claude-opus-4-6',
        source: 'observed',
      },
    })
    expect(started.error).toBeNull()
    expect(started.data?.session.identity).toMatchObject({
      harness: { value: 'claude-code', source: 'observed' },
      model: { value: 'claude-opus-4-6', source: 'observed' },
    })
    expect(tx.executionRuntimeBinding.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        executionId: 'resumed',
        authority: { not: 'projects' },
        runtimeStatus: { in: ['starting', 'connected', 'running'] },
      },
      data: {
        heartbeatAt: timestamp,
        runtimeUpdatedAt: timestamp,
      },
    })
  })

  it('refreshes observed runtime binding heartbeat on update', async () => {
    rows.push(row('live-root'))
    const updated = await service.update('org', 'live-root', {
      note: 'still working via MCP',
    })
    expect(updated.error).toBeNull()
    expect(tx.executionRuntimeBinding.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        executionId: 'live-root',
        authority: { not: 'projects' },
        runtimeStatus: { in: ['starting', 'connected', 'running'] },
      },
      data: {
        heartbeatAt: timestamp,
        runtimeUpdatedAt: timestamp,
      },
    })
  })

  it('allows a root session with unset role to link cross-Run children via workerExecutionIds and promotes role to orchestrator', async () => {
    rows.push(
      row('root', {
        role: '',
        parentExecutionId: null,
        runId: 'run-parent',
      }),
      row('child-cross', {
        role: 'implementer',
        parentExecutionId: 'root',
        delegationDepth: 1,
        runId: 'run-child',
      })
    )
    mocks.listRun.mockImplementationOnce(() => rows)
    mocks.listRun.mockImplementationOnce(() => rows)
    mocks.replaceWorkers.mockImplementationOnce(
      async (_tx, _tenant, _runId, _parent, taskId, ids) => {
        for (const r of rows) {
          if (ids.includes(r.id))
            (r as SessionRow & { taskId: string | null }).taskId = taskId
        }
        return true
      }
    )

    const updated = await service.update('org', 'root', {
      tasks: [
        {
          title: 'Coordinate worker',
          status: 'in_progress',
          workerExecutionIds: ['child-cross'],
        },
      ],
    })
    expect(updated.error).toBeNull()
    expect(updated.data?.identity.role).toBe('orchestrator')
    expect(updated.data?.children?.map((c) => c.id)).toEqual(['child-cross'])
    expect(
      updated.data?.tasks?.[0]?.workerExecutions?.map((w) => w.id)
    ).toEqual(['child-cross'])
  })

  it('returns param and descriptive reason for invalid workerExecutionIds, invalid task issueId, and other session 4xx errors', async () => {
    rows.push(row('root', { role: 'orchestrator' }))
    mocks.replaceWorkers.mockResolvedValueOnce(false)
    mocks.diagnoseInvalidWorkers.mockResolvedValueOnce(
      'foreign is not a direct child of this session.'
    )
    const badWorker = await service.update('org', 'root', {
      tasks: [
        {
          title: 'Step 1',
          status: 'pending',
          workerExecutionIds: ['foreign'],
        },
      ],
    })
    expect(badWorker.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'tasks.workerExecutionIds',
      message:
        'Invalid tasks.workerExecutionIds: foreign is not a direct child of this session.',
      description: 'foreign is not a direct child of this session.',
    })

    mocks.resolveIssue.mockResolvedValueOnce(null)
    const badIssue = await service.update('org', 'root', {
      tasks: [{ title: 'Step 1', status: 'pending', issueId: 'missing-iss' }],
    })
    expect(badIssue.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'tasks.0.issueId',
      message: expect.stringContaining('tasks.0.issueId'),
      description: expect.stringContaining('project'),
    })

    const missing = await service.retrieve('org', 'missing-session')
    expect(missing.error).toMatchObject({
      code: 'agent-sessions/not-found',
      param: 'sessionId',
    })

    mocks.resolve.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/not-found',
        status: 404,
        message: 'Organization not found.',
      },
    })
    const missingOrg = await service.update('bad-org', 'root', { note: 'hi' })
    expect(missingOrg.error).toMatchObject({
      code: 'projects/not-found',
      param: 'organizationId',
    })
  })

  it('expires pending access requests in the same transaction when ending a session', async () => {
    rows.push(
      row('root', { role: 'orchestrator' }),
      row('child', { parentExecutionId: 'root', role: 'implementer' })
    )
    const ended = await service.end('org', 'child', {
      outcome: 'failed',
      summary: 'Stopped early',
    })
    expect(ended.error).toBeNull()
    expect(tx.delegationAccessRequest.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        executionId: { in: ['child'] },
        status: 'pending',
      },
      data: {
        status: 'expired',
        decidedAt: timestamp,
      },
    })
  })

  it('hides pending access requests from terminal executions and expired tokens in the session tree', async () => {
    rows.push(
      row('root', { role: 'orchestrator', status: 'running' }),
      row('child-live', {
        parentExecutionId: 'root',
        status: 'running',
      }),
      row('child-ended', {
        parentExecutionId: 'root',
        status: 'completed',
        sessionOutcome: 'completed',
        finishedAt: timestamp,
      }),
      row('child-cancelled', {
        parentExecutionId: 'root',
        status: 'cancelled',
      }),
      row('child-exited-runtime', {
        parentExecutionId: 'root',
        status: 'running',
        runtimeBinding: {
          provider: 'host',
          authority: 'projects',
          harness: 'codex',
          model: null,
          reasoningEffort: null,
          accessMode: 'standard',
          threadRef: null,
          runRef: null,
          machineId: null,
          pid: null,
          runtimeStatus: 'exited',
          heartbeatAt: timestamp,
          runtimeUpdatedAt: timestamp,
          metadata: null,
        },
      })
    )
    mocks.accessRequests.mockResolvedValue([
      {
        id: 'dlar_live',
        executionId: 'child-live',
        parentExecutionId: 'root',
        issueId: 'iss_1',
        capability: 'issue.read',
        reason: 'Active worker request',
        status: 'pending',
        tokenExpired: false,
        executionTerminal: false,
      },
      {
        id: 'dlar_expired_token',
        executionId: 'child-live',
        parentExecutionId: 'root',
        issueId: 'iss_2',
        capability: 'issue.read',
        reason: 'Token expired',
        status: 'pending',
        tokenExpired: true,
        executionTerminal: false,
      },
      {
        id: 'dlar_ended_worker',
        executionId: 'child-ended',
        parentExecutionId: 'root',
        issueId: 'iss_3',
        capability: 'issue.read',
        reason: 'Stuck row from completed worker',
        status: 'pending',
        tokenExpired: false,
        executionTerminal: false,
      },
      {
        id: 'dlar_cancelled_worker',
        executionId: 'child-cancelled',
        parentExecutionId: 'root',
        issueId: 'iss_4',
        capability: 'issue.read',
        reason: 'Stuck row from cancelled worker',
        status: 'pending',
        tokenExpired: false,
        executionTerminal: false,
      },
      {
        id: 'dlar_exited_runtime',
        executionId: 'child-exited-runtime',
        parentExecutionId: 'root',
        issueId: 'iss_5',
        capability: 'issue.read',
        reason: 'Stuck row from exited runtime worker',
        status: 'pending',
        tokenExpired: false,
        executionTerminal: false,
      },
      {
        id: 'dlar_already_expired',
        executionId: 'child-ended',
        parentExecutionId: 'root',
        issueId: 'iss_6',
        capability: 'issue.read',
        reason: 'Historical expired request',
        status: 'expired',
        tokenExpired: false,
        executionTerminal: false,
      },
    ])

    const listed = await service.list('org', { state: 'all' })
    expect(listed.error).toBeNull()
    const root = listed.data!.sessions[0]!
    expect(root.accessRequests?.map((request) => request.id)).toEqual([
      'dlar_live',
    ])
    const liveChild = root.children?.find((child) => child.id === 'child-live')
    expect(liveChild?.accessRequests?.map((request) => request.id)).toEqual([
      'dlar_live',
    ])
    const endedChild = root.children?.find(
      (child) => child.id === 'child-ended'
    )
    expect(endedChild?.accessRequests?.map((request) => request.id)).toEqual([
      'dlar_already_expired',
    ])
    const cancelledChild = root.children?.find(
      (child) => child.id === 'child-cancelled'
    )
    expect(cancelledChild?.accessRequests).toEqual([])
    const exitedChild = root.children?.find(
      (child) => child.id === 'child-exited-runtime'
    )
    expect(exitedChild?.accessRequests).toEqual([])
  })
})

describe('re-parenting a live session (PROJ-210)', () => {
  const withTreeQueries = async (work: () => Promise<void>) => {
    const execution = tx.execution as Record<string, unknown>
    execution.findFirst = vi.fn(({ where }) => {
      const found = rows.find((row) => row.id === where.id)
      return found ? { parentExecutionId: found.parentExecutionId } : null
    })
    execution.findMany = vi.fn(({ where }) =>
      rows
        .filter((row) =>
          where.parentExecutionId.in.includes(row.parentExecutionId)
        )
        .map(({ id, delegationDepth }) => ({ id, delegationDepth }))
    )
    try {
      await work()
    } finally {
      delete execution.findFirst
      delete execution.findMany
    }
  }

  it('moves a worker and its subtree under the real orchestrator', async () => {
    rows.push(
      row('orchestrator', { role: 'orchestrator' }),
      row('ghost', { role: 'orchestrator' }),
      row('worker', { parentExecutionId: 'ghost', delegationDepth: 1 }),
      row('grandchild', { parentExecutionId: 'worker', delegationDepth: 2 }),
      row('other', { parentExecutionId: 'orchestrator', delegationDepth: 1 })
    )
    rows[0]!.run.delegationMaxDepth = 3
    await withTreeQueries(async () => {
      const result = await service.update('org', 'worker', {
        parentId: 'orchestrator',
      })
      expect(result.error).toBeNull()
    })
    expect(rows[2]).toMatchObject({
      parentExecutionId: 'orchestrator',
      delegationDepth: 1,
    })
    expect(rows[3]?.delegationDepth).toBe(2)
  })

  it('refuses cycles, other projects and ended parents', async () => {
    rows.push(
      row('a', { role: 'orchestrator' }),
      row('b', { parentExecutionId: 'a', delegationDepth: 1 }),
      row('elsewhere', {
        run: { ...row().run, projectId: 'other-project' },
      }),
      row('done', { finishedAt: timestamp, sessionOutcome: 'completed' })
    )
    await withTreeQueries(async () => {
      expect(
        (await service.update('org', 'a', { parentId: 'b' })).error?.code
      ).toBe('agent-sessions/invalid-parent')
      expect(
        (await service.update('org', 'a', { parentId: 'a' })).error?.code
      ).toBe('agent-sessions/invalid-parent')
      expect(
        (await service.update('org', 'b', { parentId: 'elsewhere' })).error
          ?.code
      ).toBe('agent-sessions/invalid-parent')
      expect(
        (await service.update('org', 'b', { parentId: 'done' })).error?.code
      ).toBe('agent-sessions/ended')
    })
    expect(rows[1]?.parentExecutionId).toBe('a')
  })
})

describe('idleExpired', () => {
  const at = Date.parse('2026-11-28T12:00:00Z')
  const session = (
    ago: number,
    state: 'idle' | 'ended' = 'idle',
    children?: unknown[]
  ) =>
    ({
      state,
      startedAt: new Date(at - ago).toISOString(),
      lastActivityAt: new Date(at - ago).toISOString(),
      children,
    }) as never
  it('drops long-idle sessions unless a worker is still open', async () => {
    const { idleExpired, IDLE_DROP_MS } =
      await import('./agent-session.service.js')
    expect(idleExpired(session(IDLE_DROP_MS - 1), at)).toBe(false)
    expect(idleExpired(session(IDLE_DROP_MS), at)).toBe(true)
    expect(
      idleExpired(session(IDLE_DROP_MS, 'idle', [session(1000)]), at)
    ).toBe(false)
    expect(
      idleExpired(session(IDLE_DROP_MS, 'idle', [session(1000, 'ended')]), at)
    ).toBe(true)
  })
})

describe('moving a no-Issue bucket session to a real Issue (PROJ-243)', () => {
  const standingRow = (
    id = 'orch-bucket',
    extra: Record<string, unknown> = {}
  ) =>
    row(id, {
      role: 'orchestrator',
      runId: 'run-standing',
      run: {
        id: 'run-standing',
        steps: [],
        projectId: 'project-inv',
        issueId: 'standing-inv-235',
        issue: {
          id: 'standing-inv-235',
          identifier: 'INV-235',
          goalId: null,
          creatorActorId: 'agent-sessions:standing',
        },
      },
      ...extra,
    })

  it('moves a bucket session to the Issue it claimed or created, keeping that claim (PROJ-261)', async () => {
    rows.push(standingRow('orch-claim'))
    mocks.startLookups.mockResolvedValue({
      project: { id: 'project-proj' },
      goal: null,
      issue: { id: 'issue-defect', creatorActorId: 'agent_x' },
      state: null,
      type: null,
    })
    mocks.findOpenRunByIssue.mockResolvedValue({
      id: 'run-defect',
      status: 'implementing',
      startedAt: 1n,
    })
    tx.execution.update.mockImplementation(({ where, data }) => {
      const target = rows.find((entry) => entry.id === where.id)!
      Object.assign(
        target,
        Object.fromEntries(
          Object.entries(data).filter(([, value]) => value !== undefined)
        )
      )
      if (data.runId === 'run-defect') {
        target.run = {
          ...target.run,
          id: 'run-defect',
          projectId: 'project-proj',
          issueId: 'issue-defect',
          issue: {
            id: 'issue-defect',
            identifier: 'PROJ-300',
            goalId: null,
            creatorActorId: 'agent_x',
          },
        } as SessionRow['run']
      }
      return target
    })
    expect(
      await service.moveBucketSessionToIssue(
        'org',
        'orch-claim',
        'PROJ-300',
        'usr_1',
        'usr_launcher'
      )
    ).toBe(true)
    expect(tx.run.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { createdByUserId: 'usr_launcher' } })
    )
    const claims = await import('../issue-claims/index.js')
    expect(claims.releaseForExecutions).toHaveBeenCalledWith(
      tx,
      'tenant',
      ['orch-claim'],
      'moved',
      expect.any(BigInt),
      'issue-defect'
    )
    expect(tx.issueClaim.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        executionId: { in: ['orch-claim'] },
        issueId: 'issue-defect',
      }),
      data: expect.objectContaining({ runId: 'run-defect' }),
    })
  })

  it('moves a standing-bucket session to a real Issue via update so later children follow its new Run', async () => {
    const orch = standingRow('orch-bucket', {
      assignedTasks: [
        {
          id: 'task-1',
          title: 'Investigate',
          status: 'in-progress',
          position: 0,
          issueId: 'standing-inv-235',
          updatedAt: timestamp,
        },
      ],
    })
    rows.push(orch)
    mocks.startLookups.mockResolvedValue({
      project: { id: 'project-proj' },
      goal: null,
      issue: { id: 'issue-proj-243', creatorActorId: 'usr_1' },
      state: null,
      type: null,
    })
    mocks.findOpenRunByIssue.mockResolvedValue({
      id: 'run-proj-243',
      status: 'implementing',
      startedAt: 1n,
    })
    tx.execution.update.mockImplementation(({ where, data }) => {
      const target = rows.find((entry) => entry.id === where.id)!
      Object.assign(
        target,
        Object.fromEntries(
          Object.entries(data).filter(([, value]) => value !== undefined)
        )
      )
      if (data.runId === 'run-proj-243') {
        target.run = {
          ...target.run,
          id: 'run-proj-243',
          projectId: 'project-proj',
          issueId: 'issue-proj-243',
          issue: {
            id: 'issue-proj-243',
            identifier: 'PROJ-243',
            goalId: null,
            creatorActorId: 'usr_1',
          },
        } as SessionRow['run']
      }
      return target
    })

    const canWriteProject = vi.fn(async () => true)
    const moved = await service.update(
      'org',
      'orch-bucket',
      {
        issueKey: 'PROJ-243',
        title: 'Fix session rebinding',
        stage: 'planning',
      },
      {
        actorUserId: 'usr_1',
        createdByUserId: 'usr_launcher',
        canWriteProject,
      }
    )
    expect(canWriteProject).toHaveBeenCalledBefore(mocks.transaction)
    expect(moved.error).toBeNull()
    expect(moved.data?.id).toBe('orch-bucket')
    expect(moved.data?.runId).toBe('run-proj-243')
    expect(moved.data?.projectId).toBe('project-proj')
    expect(moved.data?.issueId).toBe('issue-proj-243')
    expect(moved.data?.issueKey).toBe('PROJ-243')
    expect(moved.data?.unplanned).toBeUndefined()
    expect(tx.run.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { createdByUserId: 'usr_launcher' } })
    )

    expect(tx.runTask.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        assignedExecutionId: 'orch-bucket',
        issueId: 'standing-inv-235',
      }),
      data: expect.objectContaining({
        projectId: 'project-proj',
        issueId: 'issue-proj-243',
      }),
    })
    expect(tx.runTaskAttempt.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        executionId: 'orch-bucket',
        runId: 'run-standing',
      }),
      data: expect.objectContaining({ runId: 'run-proj-243' }),
    })

    const claims = await import('../issue-claims/index.js')
    expect(claims.releaseForExecutions).toHaveBeenCalledWith(
      tx,
      'tenant',
      ['orch-bucket'],
      'moved',
      expect.any(BigInt),
      'issue-proj-243'
    )
    expect(claims.claimIssue).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        projectId: 'project-proj',
        issueId: 'issue-proj-243',
        runId: 'run-proj-243',
        executionId: 'orch-bucket',
        ownerUserId: 'usr_1',
      })
    )

    // A later child started under the moved orchestrator follows into PROJ-243's Run.
    mocks.execution.mockImplementation((input) => {
      const parent = rows.find((entry) => entry.id === input.parentExecutionId)
      rows.push(
        row(input.id, {
          ...input,
          run: parent ? parent.run : row().run,
        })
      )
      return rows.at(-1)
    })
    const child = await service.start('org', {
      title: 'Implement fix',
      parent: { sessionId: 'orch-bucket' },
    })
    expect(child.error).toBeNull()
    expect(child.data?.session.parentId).toBe('orch-bucket')
    expect(child.data?.session.runId).toBe('run-proj-243')
    expect(child.data?.session.projectId).toBe('project-proj')
    expect(child.data?.session.issueId).toBe('issue-proj-243')
    expect(child.data?.session.issueKey).toBe('PROJ-243')
  })

  it('treats update with the Issue the session is already on as an idempotent no-op', async () => {
    rows.push(
      row('real-orch', {
        role: 'orchestrator',
        runId: 'run-proj-243',
        run: {
          id: 'run-proj-243',
          steps: [],
          projectId: 'project-proj',
          issueId: 'issue-proj-243',
          issue: {
            id: 'issue-proj-243',
            identifier: 'PROJ-243',
            goalId: null,
            creatorActorId: 'usr_1',
          },
        },
      })
    )
    mocks.startLookups.mockResolvedValue({
      project: { id: 'project-proj' },
      goal: null,
      issue: { id: 'issue-proj-243', creatorActorId: 'usr_1' },
      state: null,
      type: null,
    })
    const res = await service.update('org', 'real-orch', {
      issueKey: 'PROJ-243',
      stage: 'verifying',
    })
    expect(res.error).toBeNull()
    expect(res.data?.runId).toBe('run-proj-243')
    const claims = await import('../issue-claims/index.js')
    expect(claims.releaseForExecutions).not.toHaveBeenCalled()
    expect(claims.claimIssue).not.toHaveBeenCalled()
  })

  it('refuses moving via update for real-Issue, Brief, child, standing-target, or unwritable-project sessions', async () => {
    rows.push(
      row('real-orch', {
        runId: 'run-real',
        run: {
          id: 'run-real',
          steps: [],
          projectId: 'project-proj',
          issueId: 'issue-real',
          issue: {
            id: 'issue-real',
            identifier: 'PROJ-10',
            goalId: null,
            creatorActorId: 'usr_1',
          },
        },
      }),
      standingRow('briefed', { briefId: 'impbrf_1' }),
      standingRow('child-on-bucket', {
        parentExecutionId: 'other-parent',
        delegationDepth: 1,
      }),
      standingRow('bucket-ok')
    )
    tx.issue.findFirst.mockResolvedValue(null)
    mocks.startLookups.mockResolvedValue({
      project: { id: 'project-proj' },
      goal: null,
      issue: { id: 'issue-proj-243', creatorActorId: 'usr_1' },
      state: null,
      type: null,
    })

    const realMove = await service.update('org', 'real-orch', {
      issueKey: 'PROJ-243',
    })
    expect(realMove.error?.code).toBe('projects/invalid-request')
    expect(realMove.error?.message).toContain('standing no-Issue bucket')

    const briefMove = await service.update('org', 'briefed', {
      issueKey: 'PROJ-243',
    })
    expect(briefMove.error?.code).toBe('projects/invalid-request')
    expect(briefMove.error?.message).toContain('Brief')

    const childMove = await service.update('org', 'child-on-bucket', {
      issueKey: 'PROJ-243',
    })
    expect(childMove.error?.code).toBe('projects/invalid-request')
    expect(childMove.error?.message).toContain('child session')

    const forbiddenProject = await service.update(
      'org',
      'bucket-ok',
      { issueKey: 'PROJ-243' },
      { canWriteProject: async () => false }
    )
    expect(forbiddenProject.error?.code).toBe('agent-sessions/issue-not-found')

    mocks.startLookups.mockResolvedValueOnce({
      project: { id: 'project-proj' },
      goal: null,
      issue: {
        id: 'standing-other',
        creatorActorId: 'agent-sessions:standing',
      },
      state: null,
      type: null,
    })
    const bucketTarget = await service.update('org', 'bucket-ok', {
      issueKey: 'PROJ-1',
    })
    expect(bucketTarget.error?.code).toBe('projects/invalid-request')
    expect(bucketTarget.error?.message).toContain('real Issue')
  })

  it('moves a standing-bucket session to a real Issue via start by nativeRef so later children follow its new Run', async () => {
    rows.push(
      standingRow('orch-native', {
        nativeRef: 'claude-code:orch-native',
      })
    )
    mocks.startLookups.mockResolvedValue({
      project: { id: 'project-proj' },
      goal: null,
      issue: { id: 'issue-proj-243', creatorActorId: 'usr_1' },
      state: null,
      type: null,
    })
    mocks.findOpenRunByIssue.mockResolvedValue({
      id: 'run-proj-243',
      status: 'implementing',
      startedAt: 1n,
    })
    tx.execution.update.mockImplementation(({ where, data }) => {
      const target = rows.find((entry) => entry.id === where.id)!
      Object.assign(
        target,
        Object.fromEntries(
          Object.entries(data).filter(([, value]) => value !== undefined)
        )
      )
      if (data.runId === 'run-proj-243') {
        target.run = {
          ...target.run,
          id: 'run-proj-243',
          projectId: 'project-proj',
          issueId: 'issue-proj-243',
          issue: {
            id: 'issue-proj-243',
            identifier: 'PROJ-243',
            goalId: null,
            creatorActorId: 'usr_1',
          },
        } as SessionRow['run']
      }
      return target
    })

    const moved = await service.start('org', {
      title: 'Fix PROJ-243',
      issueKey: 'PROJ-243',
      nativeRef: 'claude-code:orch-native',
      identity: { role: 'orchestrator', source: 'reported' },
    })
    expect(moved.error).toBeNull()
    expect(moved.data?.session.id).toBe('orch-native')
    expect(moved.data?.session.runId).toBe('run-proj-243')
    expect(moved.data?.session.issueKey).toBe('PROJ-243')
    expect(moved.data?.session.unplanned).toBeUndefined()

    mocks.execution.mockImplementation((input) => {
      const parent = rows.find((entry) => entry.id === input.parentExecutionId)
      rows.push(
        row(input.id, {
          ...input,
          run: parent ? parent.run : row().run,
        })
      )
      return rows.at(-1)
    })
    const child = await service.start('org', {
      title: 'Child worker',
      parent: { sessionId: 'orch-native' },
    })
    expect(child.error).toBeNull()
    expect(child.data?.session.parentId).toBe('orch-native')
    expect(child.data?.session.runId).toBe('run-proj-243')
    expect(child.data?.session.issueKey).toBe('PROJ-243')
  })

  it('attaches an observed runtime binding with pid, pidStartTime, and machineId on hook/MCP start (PROJ-257)', async () => {
    tx.machine.findUnique.mockResolvedValueOnce({ id: 'mch_hz' })
    tx.executionRuntimeBinding.findUnique.mockResolvedValueOnce(null)
    tx.executionRuntimeBinding.create.mockResolvedValueOnce({})
    const result = await service.start('org', {
      title: 'Claude Code session',
      projectKey: 'PROJ',
      unplanned: true,
      nativeRef: 'claude-code:hook-1',
      machineId: 'mch_hz',
      pid: 4242,
      pidStartTime: '123456',
      identity: { harness: 'claude-code', source: 'observed' },
    })
    expect(result.error).toBeNull()
    expect(tx.executionRuntimeBinding.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        provider: 'local',
        authority: 'observed',
        machineId: 'mch_hz',
        pid: 4242,
        pidStartTime: '123456',
        runtimeStatus: 'running',
        heartbeatAt: timestamp,
      }),
    })
  })

  it('leaves the standing no-Issue Run and shared Runs with another live root open when one root session ends', async () => {
    rows.push(
      row('unplanned-1', {
        runId: 'standing-run',
        run: {
          ...row().run,
          id: 'standing-run',
          issueId: 'standing-issue',
          issue: {
            ...row().run.issue,
            id: 'standing-issue',
            identifier: 'INV-235',
            creatorActorId: 'agent-sessions:standing',
          },
        } as SessionRow['run'],
      })
    )
    const standingRes = await service.end('org', 'unplanned-1', {
      outcome: 'completed',
      summary: 'Done',
    })
    expect(standingRes.error).toBeNull()
    expect(tx.run.update).not.toHaveBeenCalled()
    expect(mocks.endClosedRunExecutions).not.toHaveBeenCalled()

    rows.length = 0
    rows.push(
      row('orch-1', { runId: 'shared-run' }),
      row('orch-2', { runId: 'shared-run' })
    )
    ;(
      tx.execution as unknown as {
        findFirst?: ReturnType<typeof vi.fn>
      }
    ).findFirst = vi.fn().mockResolvedValueOnce({ id: 'orch-2' })
    try {
      const sharedRes = await service.end('org', 'orch-1', {
        outcome: 'completed',
        summary: 'First finished',
      })
      expect(sharedRes.error).toBeNull()
      expect(tx.run.update).not.toHaveBeenCalled()
      expect(mocks.endClosedRunExecutions).not.toHaveBeenCalled()
    } finally {
      delete (tx.execution as unknown as { findFirst?: unknown }).findFirst
    }
  })

  it('ends only its own workers when another live session shares the Run (PROJ-261)', async () => {
    rows.push(
      row('orch-1', { runId: 'shared-run' }),
      row('orch-2', { runId: 'shared-run' })
    )
    mocks.endSessionDescendants.mockResolvedValueOnce(['worker-1'])
    ;(
      tx.execution as unknown as { findFirst?: ReturnType<typeof vi.fn> }
    ).findFirst = vi.fn().mockResolvedValueOnce({ id: 'orch-2' })
    try {
      const res = await service.end('org', 'orch-1', {
        outcome: 'completed',
        summary: 'First finished',
      })
      expect(res.error).toBeNull()
      expect(mocks.endSessionDescendants).toHaveBeenCalledWith(
        tx,
        'tenant',
        expect.any(BigInt),
        'orch-1'
      )
      const claims = await import('../issue-claims/index.js')
      expect(claims.releaseForExecutions).toHaveBeenCalledWith(
        tx,
        'tenant',
        ['worker-1'],
        'ended',
        expect.any(BigInt)
      )
      expect(tx.run.update).not.toHaveBeenCalled()
      expect(mocks.endClosedRunExecutions).not.toHaveBeenCalled()
    } finally {
      delete (tx.execution as unknown as { findFirst?: unknown }).findFirst
    }
  })

  it('completes the Run only when no other live session remains (PROJ-261)', async () => {
    rows.push(row('only', { runId: 'solo-run' }))
    ;(
      tx.execution as unknown as { findFirst?: ReturnType<typeof vi.fn> }
    ).findFirst = vi.fn().mockResolvedValueOnce(null)
    try {
      const res = await service.end('org', 'only', {
        outcome: 'completed',
        summary: 'Done',
      })
      expect(res.error).toBeNull()
      expect(tx.run.update).toHaveBeenCalled()
      expect(mocks.endClosedRunExecutions).toHaveBeenCalled()
      expect(mocks.endSessionDescendants).not.toHaveBeenCalled()
    } finally {
      delete (tx.execution as unknown as { findFirst?: unknown }).findFirst
    }
  })

  it('leaves a session on a real Issue where it is when asked to leave the bucket (PROJ-261)', async () => {
    rows.push(row('real-root'))
    expect(
      await service.moveBucketSessionToIssue('org', 'real-root', 'PROJ-1')
    ).toBe(false)
  })

  it('rebinds an unplanned root session and its open in-process sub-agents off the standing bucket when tasks carry a real issueId', async () => {
    const standingRun = {
      ...row().run,
      id: 'standing-run',
      projectId: 'project',
      issueId: 'standing-issue',
      issue: {
        ...row().run.issue,
        id: 'standing-issue',
        identifier: 'INV-235',
        creatorActorId: 'agent-sessions:standing',
      },
    } as SessionRow['run']
    rows.push(
      row('root-standing', {
        runId: 'standing-run',
        run: standingRun,
      }),
      row('sub-open', {
        runId: 'standing-run',
        parentExecutionId: 'root-standing',
        delegationDepth: 1,
        briefId: null,
        run: standingRun,
      })
    )
    mocks.resolveIssue.mockResolvedValue({
      id: 'iss_real_252',
      projectId: 'project',
      identifier: 'PROJ-252',
      creatorActorId: 'usr_1',
      deletedAt: null,
      archivedAt: null,
    })
    mocks.findOpenRunByIssue.mockResolvedValueOnce({
      id: 'run-proj-252',
      status: 'implementing',
      startedAt: timestamp,
    })
    const findMany = vi.fn().mockResolvedValueOnce([{ id: 'sub-open' }])
    const updateMany = vi.fn().mockResolvedValue({ count: 1 })
    ;(
      tx.execution as unknown as {
        findMany?: typeof findMany
        updateMany?: typeof updateMany
      }
    ).findMany = findMany
    ;(
      tx.execution as unknown as {
        updateMany?: typeof updateMany
      }
    ).updateMany = updateMany
    tx.execution.update.mockImplementation(async ({ where, data }) => {
      const target = rows.find((entry) => entry.id === where.id)!
      Object.assign(
        target,
        Object.fromEntries(
          Object.entries(data).filter(([, value]) => value !== undefined)
        )
      )
      if (data.runId === 'run-proj-252') {
        target.run = {
          ...target.run,
          id: 'run-proj-252',
          projectId: 'project',
          issueId: 'iss_real_252',
          issue: {
            ...target.run.issue,
            id: 'iss_real_252',
            identifier: 'PROJ-252',
            creatorActorId: 'usr_1',
          },
        } as SessionRow['run']
      }
      return target
    })
    try {
      const updated = await service.update('org', 'root-standing', {
        tasks: [
          {
            title: 'Fix session binding',
            status: 'in_progress',
            issueId: 'PROJ-252',
          },
        ],
      })
      expect(updated.error).toBeNull()
      expect(updated.data?.runId).toBe('run-proj-252')
      expect(updated.data?.issueKey).toBe('PROJ-252')
      expect(updateMany).toHaveBeenCalledWith({
        where: { tenantId: 'tenant', id: { in: ['sub-open'] } },
        data: {
          runId: 'run-proj-252',
          assignedIssueId: null,
          updatedAt: timestamp,
        },
      })
      const claims = await import('../issue-claims/index.js')
      expect(claims.releaseForExecutions).toHaveBeenCalledWith(
        tx,
        'tenant',
        ['root-standing', 'sub-open'],
        'moved',
        timestamp,
        'iss_real_252'
      )
      expect(claims.claimIssue).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          executionId: 'root-standing',
          issueId: 'iss_real_252',
          runId: 'run-proj-252',
          join: true,
        })
      )
    } finally {
      delete (tx.execution as unknown as { findMany?: unknown }).findMany
      delete (tx.execution as unknown as { updateMany?: unknown }).updateMany
    }
  })
})

describe('withHarnessFromNativeRef', () => {
  it('records the harness a session names through its ref', () => {
    expect(
      service.withHarnessFromNativeRef({
        title: 'Orchestrate',
        nativeRef: 'claude-code:conversation',
        identity: { role: 'orchestrator', source: 'reported' },
      }).identity
    ).toEqual({
      role: 'orchestrator',
      harness: 'claude-code',
      source: 'observed',
    })
  })

  it('keeps a harness the caller sent and leaves sessions without a ref alone', () => {
    const named = {
      title: 'Work',
      nativeRef: 'codex:thread',
      identity: { harness: 'opencode', source: 'observed' as const },
    }
    expect(service.withHarnessFromNativeRef(named)).toBe(named)
    const bare = { title: 'Work' }
    expect(service.withHarnessFromNativeRef(bare)).toBe(bare)
  })
})

describe('withoutRunSteps', () => {
  it('drops Run steps from every session in the live list, children included', () => {
    const tree = [
      {
        id: 'root',
        runSteps: [{ id: 'step' }],
        children: [{ id: 'worker', runSteps: [{ id: 'step' }], children: [] }],
      },
    ] as unknown as Parameters<typeof service.withoutRunSteps>[0]
    const listed = service.withoutRunSteps(tree)
    expect(listed[0]).not.toHaveProperty('runSteps')
    expect(listed[0]?.children?.[0]).not.toHaveProperty('runSteps')
    expect(listed[0]?.children?.[0]?.id).toBe('worker')
  })
})

describe('withoutReplacedCopies', () => {
  it('lists each agent once: idle replaced copies go, ended ones stay as history', () => {
    const tree = [
      {
        id: 'root',
        state: 'active',
        children: [
          {
            id: 'idle-copy',
            state: 'idle',
            replacedBy: 'current',
            children: [],
          },
          {
            id: 'ended-copy',
            state: 'ended',
            replacedBy: 'current',
            children: [],
          },
          { id: 'current', state: 'active', replacedBy: null, children: [] },
        ],
      },
    ] as unknown as Parameters<typeof service.withoutReplacedCopies>[0]
    expect(
      service.withoutReplacedCopies(tree)[0]?.children?.map((child) => child.id)
    ).toEqual(['ended-copy', 'current'])
  })

  it('keeps a replaced copy that still has an unended worker under it', () => {
    const tree = [
      {
        id: 'earlier',
        state: 'idle',
        replacedBy: 'current',
        children: [{ id: 'worker', state: 'active', children: [] }],
      },
    ] as unknown as Parameters<typeof service.withoutReplacedCopies>[0]
    expect(
      service.withoutReplacedCopies(tree)[0]?.children?.map((child) => child.id)
    ).toEqual(['worker'])
  })
})

describe('live', () => {
  it('projects the running tree to orchestrators and workers in the list shape', async () => {
    rows.push(
      row('orchestrator'),
      row('worker', { parentExecutionId: 'orchestrator', delegationDepth: 1 }),
      row('ended', { finishedAt: timestamp, sessionOutcome: 'completed' })
    )
    const result = await service.live('org', { userId: null })
    expect(result.error).toBeNull()
    expect(result.data?.object).toBe('list')
    expect(result.data?.data.map((agent) => agent.executionId)).toEqual([
      'orchestrator',
    ])
    expect(
      result.data?.data[0]?.workers.map((agent) => agent.executionId)
    ).toEqual(['worker'])
    expect(result.data?.data[0]).not.toHaveProperty('runSteps')
  })
})
