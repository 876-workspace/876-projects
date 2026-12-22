/* eslint-disable @typescript-eslint/no-explicit-any -- the in-memory rows and filters are untyped by design */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A small in-memory database that evaluates the Prisma filters the activity
 * write, the sweep and the reconcile rules use, so those run unmocked.
 */
const db = vi.hoisted(() => {
  type Row = Record<string, any>
  const runs: Row[] = []
  const executions: Row[] = []
  const bindings: Row[] = []
  const reports: Row[] = []
  const operators = [
    'in',
    'notIn',
    'not',
    'lte',
    'lt',
    'gt',
    'gte',
    'startsWith',
  ]
  const many = (value: any) => (Array.isArray(value) ? value : [value])

  function matches(row: Row, where: Row): boolean {
    return Object.entries(where).every(([key, condition]: [string, any]) => {
      if (condition === undefined) return true
      if (key === 'AND')
        return many(condition).every((item: Row) => matches(row, item))
      if (key === 'OR') return condition.some((item: Row) => matches(row, item))
      if (key === 'NOT')
        return !many(condition).some((item: Row) => matches(row, item))
      const value = row[key] ?? null
      if (condition === null) return value === null
      if (typeof condition !== 'object') return value === condition
      if ('is' in condition)
        return condition.is === null
          ? value === null
          : value !== null && matches(value, condition.is)
      if ('isNot' in condition)
        return !(value !== null && matches(value, condition.isNot))
      if ('some' in condition)
        return value.some((item: Row) => matches(item, condition.some))
      if ('none' in condition)
        return !value.some((item: Row) => matches(item, condition.none))
      const keys = Object.keys(condition)
      if (keys.every((name) => operators.includes(name)))
        return keys.every((name) => {
          const expected = condition[name]
          if (name === 'in') return expected.includes(value)
          if (name === 'notIn') return !expected.includes(value)
          if (name === 'not') return value !== expected
          if (value === null) return false
          if (name === 'lte') return value <= expected
          if (name === 'lt') return value < expected
          if (name === 'gt') return value > expected
          if (name === 'gte') return value >= expected
          return value.startsWith(expected)
        })
      return value !== null && matches(value, condition)
    })
  }

  const table = (rows: Row[]) => {
    const select = (where: Row = {}) =>
      rows.filter((row) => matches(row, where))
    const update = (where: Row, data: Row) => {
      const found = select(where)
      for (const row of found) Object.assign(row, data)
      return found
    }
    return {
      findMany: vi.fn(async (args: Row = {}) => select(args.where)),
      findFirst: vi.fn(async (args: Row = {}) => select(args.where)[0] ?? null),
      updateMany: vi.fn(async ({ where, data }: Row) => ({
        count: update(where, data).length,
      })),
      updateManyAndReturn: vi.fn(async ({ where, data }: Row) =>
        update(where, data).map((row) => ({ id: row.id }))
      ),
    }
  }

  const client = {
    execution: table(executions),
    executionRuntimeBinding: table(bindings),
    executionReport: {
      upsert: vi.fn(async ({ create }: Row) => {
        reports.push(create)
        return create
      }),
    },
    machine: { findMany: vi.fn(async () => []) },
    delegationAccessRequest: {
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    $queryRaw: vi.fn(async () => executions.map(({ id }) => ({ id }))),
  }

  function addRun(id: string, status = 'running') {
    const run = {
      id,
      status,
      get executions() {
        return executions.filter((row) => row.runId === id)
      },
    }
    runs.push(run)
    return run
  }

  function addExecution(id: string, extra: Row = {}) {
    const row: Row = {
      id,
      tenantId: 'tenant',
      runId: 'run',
      parentExecutionId: null,
      sessionTitle: 'Work',
      status: 'running',
      sessionOutcome: null,
      finishedAt: null,
      terminationReason: null,
      reportSummary: null,
      reportResult: null,
      lastServerActivityAt: null,
      startedAt: null,
      createdAt: 0n,
      ...extra,
    }
    Object.defineProperties(row, {
      run: { get: () => runs.find((run) => run.id === row.runId) ?? null },
      parent: {
        get: () =>
          executions.find((item) => item.id === row.parentExecutionId) ?? null,
      },
      children: {
        get: () =>
          executions.filter((item) => item.parentExecutionId === row.id),
      },
      runtimeBinding: {
        get: () => bindings.find((item) => item.executionId === row.id) ?? null,
      },
      reports: {
        get: () => reports.filter((item) => item.executionId === row.id),
      },
    })
    executions.push(row)
    return row
  }

  function addBinding(executionId: string, extra: Row = {}) {
    const row: Row = {
      tenantId: 'tenant',
      executionId,
      provider: 'local',
      authority: 'self',
      runtimeStatus: 'running',
      heartbeatAt: null,
      runtimeUpdatedAt: null,
      terminationReason: null,
      pid: null,
      exitCode: null,
      ...extra,
    }
    Object.defineProperty(row, 'execution', {
      get: () => executions.find((item) => item.id === executionId) ?? null,
    })
    bindings.push(row)
    return row
  }

  function reset() {
    for (const rows of [runs, executions, bindings, reports]) rows.length = 0
  }

  return { client, addRun, addExecution, addBinding, reports, reset }
})

vi.mock('../../db/index.js', () => ({ prisma: db.client }))

import type { Prisma } from '../../db/generated/prisma/client.js'
import { endOrphanExecutions } from '../delivery/delivery.execution-sweep.js'
import { createAgentSessionActivity } from './agent-session.activity.js'
import { reconcile, touch } from './agent-session.repository.js'

const tx = db.client as unknown as Prisma.TransactionClient
const START = Date.parse('2026-12-01T00:00:00Z')
const seconds = () => BigInt(Math.floor(Date.now() / 1000))
const minutes = (count: number) => vi.advanceTimersByTimeAsync(count * 60_000)

function connect() {
  const middleware = createAgentSessionActivity({
    resolveTenant: async () => ({ id: 'tenant' }),
    touch,
  })
  /** One authenticated 876 call carrying a session header or a worker token. */
  return async (session?: string, tokenExecutionId?: string) => {
    const next = vi.fn()
    await middleware(
      {
        params: { organizationId: 'org' },
        header: () => session,
      } as never,
      {
        locals: tokenExecutionId
          ? { projectsDelegation: { executionId: tokenExecutionId } }
          : {},
      } as never,
      next
    )
    expect(next).toHaveBeenCalledOnce()
  }
}

const sweep = () => endOrphanExecutions(tx, 'tenant', seconds())

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
  db.reset()
  db.addRun('run')
})
afterEach(() => vi.useRealTimers())

describe('a session that keeps calling 876 stays open', () => {
  it('survives 20 minutes of tool calls with no heartbeat', async () => {
    const call = connect()
    const session = db.addExecution('session', { startedAt: seconds() })
    for (let step = 0; step < 120; step += 1) {
      await call('session')
      await vi.advanceTimersByTimeAsync(10_000)
      expect(await sweep()).toEqual([])
    }
    expect(session.status).toBe('running')
  })

  it('writes activity at most once a minute for one session', async () => {
    const call = connect()
    db.addExecution('session', { startedAt: seconds() })
    db.client.execution.updateMany.mockClear()
    for (let step = 0; step < 36; step += 1) {
      await call('session')
      await vi.advanceTimersByTimeAsync(10_000)
    }
    const writes = db.client.execution.updateMany.mock.calls.filter(
      ([args]) => args.data.lastServerActivityAt && !args.data.status
    )
    expect(writes.length).toBeGreaterThan(0)
    expect(writes.length).toBeLessThanOrEqual(6)
  })

  it('counts the reads of a worker that only sends its delegation token', async () => {
    const call = connect()
    const worker = db.addExecution('worker', { startedAt: seconds() })
    db.addBinding('worker')
    for (let step = 0; step < 10; step += 1) {
      await call(undefined, 'worker')
      await minutes(2)
      expect(await sweep()).toEqual([])
    }
    expect(worker.status).toBe('running')
  })

  it('counts calls from a locally bound worker whose Run has no session title', async () => {
    const call = connect()
    db.addRun('delivery')
    db.addExecution('worker', {
      runId: 'delivery',
      sessionTitle: null,
      status: 'queued',
      startedAt: seconds(),
    })
    db.addBinding('worker', { authority: 'projects' })
    for (let step = 0; step < 10; step += 1) {
      await call('worker')
      await minutes(2)
      expect(await sweep()).toEqual([])
    }
  })

  it('keeps a session whose process was marked lost while it was still calling', async () => {
    const call = connect()
    const session = db.addExecution('session', { startedAt: seconds() })
    const binding = db.addBinding('session', {
      runtimeStatus: 'lost',
      runtimeUpdatedAt: seconds(),
    })
    await minutes(1)
    await call('session')
    await minutes(3)
    expect(await reconcile(tx, 'tenant', seconds())).toEqual([])
    expect(binding.runtimeStatus).toBe('running')
    expect(session.finishedAt).toBeNull()
  })
})

describe('a session ended only as lost resumes when it calls again', () => {
  it('reopens a session the orphan sweep ended', async () => {
    const call = connect()
    const session = db.addExecution('session', { startedAt: seconds() })
    const binding = db.addBinding('session')
    await minutes(16)
    expect(await sweep()).toEqual(['session'])

    await call('session')

    expect(session).toMatchObject({
      status: 'running',
      sessionOutcome: null,
      finishedAt: null,
      terminationReason: null,
      reportSummary: null,
      lastServerActivityAt: seconds(),
    })
    expect(binding).toMatchObject({
      runtimeStatus: 'running',
      heartbeatAt: seconds(),
      terminationReason: null,
    })
    await minutes(5)
    expect(await sweep()).toEqual([])
  })

  it('reopens a worker the ten minute heartbeat rule ended with a server report', async () => {
    const call = connect()
    const worker = db.addExecution('worker', { startedAt: seconds() })
    db.addBinding('worker', { provider: 'managed', heartbeatAt: seconds() })
    await minutes(11)
    expect(await reconcile(tx, 'tenant', seconds())).toEqual(['worker'])
    expect(db.reports).toHaveLength(1)

    await call('worker')

    expect(worker).toMatchObject({
      status: 'running',
      sessionOutcome: null,
      finishedAt: null,
      reportResult: null,
    })
  })

  it.each([
    ['its own agent ended it', { terminationReason: 'completed' }],
    ['it ended without a reason', { terminationReason: null }],
    [
      'its parent ended',
      {
        terminationReason:
          'auto-ended: The parent session ended while this was still open.',
      },
    ],
    [
      'its Run closed',
      {
        terminationReason:
          'auto-ended: The run closed while this was still open.',
      },
    ],
  ])('stays ended when %s', async (_name, ending) => {
    const call = connect()
    const session = db.addExecution('session', {
      status: 'cancelled',
      sessionOutcome: 'cancelled',
      finishedAt: seconds(),
      ...ending,
    })
    await minutes(1)
    await call('session')
    expect(session.status).toBe('cancelled')
    expect(session.finishedAt).not.toBeNull()
  })

  const lost = () => ({
    status: 'cancelled',
    sessionOutcome: 'cancelled',
    finishedAt: seconds(),
    terminationReason: 'lost: No process and no heartbeat for 15 minutes.',
  })

  it('stays ended when its Run has closed since', async () => {
    const call = connect()
    db.addRun('closed', 'completed')
    const session = db.addExecution('session', { runId: 'closed', ...lost() })
    await call('session')
    expect(session.status).toBe('cancelled')
  })

  it('stays ended when its parent ended on purpose since', async () => {
    const call = connect()
    db.addExecution('parent', {
      status: 'completed',
      sessionOutcome: 'completed',
      finishedAt: seconds(),
    })
    const child = db.addExecution('child', {
      parentExecutionId: 'parent',
      ...lost(),
    })
    await call('child')
    expect(child.status).toBe('cancelled')
  })

  it('stays ended when it already filed a final report', async () => {
    const call = connect()
    const session = db.addExecution('session', lost())
    db.reports.push({ executionId: 'session', status: 'final' })
    await call('session')
    expect(session.status).toBe('cancelled')
  })
})
