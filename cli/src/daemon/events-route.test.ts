import { describe, expect, it, vi } from 'vitest'
import { Engine } from './engine.js'
import { emptyState, type Entry } from './state.js'
import type { DaemonPaths } from '@876/projects/agent-daemon'
import type { Outbox } from './outbox.js'
import type { Journal } from './journal.js'

describe('route events in events.next and startupUnconfirmed', () => {
  const dummyPaths: DaemonPaths = {
    dir: '/tmp/test',
    socket: '/tmp/test/daemon.sock',
    lock: '/tmp/test/daemon.lock',
    journal: '/tmp/test/journal.jsonl',
    state: '/tmp/test/state.json',
    outbox: '/tmp/test/outbox.jsonl',
    log: '/tmp/test/daemon.log',
    runs: '/tmp/test/runs',
  }

  it('returns route events to waiters with any: true', async () => {
    const journal = {
      append: vi.fn().mockResolvedValue(undefined),
    } as unknown as Journal
    const outbox = {
      enqueue: vi.fn().mockResolvedValue(undefined),
    } as unknown as Outbox

    const engine = new Engine({
      homeDir: '/tmp/test',
      paths: dummyPaths,
      machineId: 'host1',
      state: emptyState(),
      journal,
      outbox,
      api: () => null,
      log: () => {},
    })

    // Record route event
    const recorded = engine.recordRouteEvent({
      scopeKey: 'claude|account1|sonnet',
      status: 'suspended',
      reason: 'quota',
      resetAt: 1794234000,
    })

    expect(recorded.seq).toBe(1)
    expect(recorded.route).toEqual({
      scopeKey: 'claude|account1|sonnet',
      status: 'suspended',
      reason: 'quota',
      resetAt: 1794234000,
    })

    // Waiter with any: true receives it
    const eventResult = await engine.nextEvent({
      timeoutMs: 1000,
      any: true,
      after: 0,
    })

    expect(eventResult).not.toBeNull()
    expect(eventResult?.seq).toBe(1)
    expect(eventResult?.route?.scopeKey).toBe('claude|account1|sonnet')
    expect(eventResult?.runtimeStatus).toBe('suspended')

    // Waiter without any: true and specific parent does not receive route event
    const timeoutResult = await engine.nextEvent({
      timeoutMs: 50,
      parentExecutionId: 'parent_1',
      after: 0,
    })
    expect(timeoutResult).toBeNull()
  })

  it('resolves active long-poll waiters with any: true when recordRouteEvent is called', async () => {
    const journal = {
      append: vi.fn().mockResolvedValue(undefined),
    } as unknown as Journal
    const outbox = {
      enqueue: vi.fn().mockResolvedValue(undefined),
    } as unknown as Outbox

    const engine = new Engine({
      homeDir: '/tmp/test',
      paths: dummyPaths,
      machineId: 'host1',
      state: emptyState(),
      journal,
      outbox,
      api: () => null,
      log: () => {},
    })

    const waiterPromise = engine.nextEvent({
      timeoutMs: 2000,
      any: true,
      after: 0,
    })

    // Trigger route event while waiter is pending
    engine.recordRouteEvent({
      scopeKey: 'codex|account2|mini',
      status: 'suspended',
      reason: 'auth',
      resetAt: null,
    })

    const resolved = await waiterPromise
    expect(resolved).not.toBeNull()
    expect(resolved?.route?.scopeKey).toBe('codex|account2|mini')
    expect(resolved?.route?.reason).toBe('auth')
  })

  it('enqueues startupUnconfirmed metadata in outbox after startup window', async () => {
    let currentTime = 100_000
    const now = () => currentTime
    const journal = {
      append: vi.fn().mockResolvedValue(undefined),
    } as unknown as Journal
    const outboxEnqueue = vi.fn().mockResolvedValue(undefined)
    const outbox = { enqueue: outboxEnqueue } as unknown as Outbox

    const state = emptyState()
    const entryId = 'proc_1'
    const entry: Entry = {
      id: entryId,
      managed: true,
      phase: 'running',
      pid: 12345,
      startTime: null,
      executionId: 'exec_child_1',
      parentExecutionId: 'exec_parent_1',
      briefId: 'brief_1',
      nativeRef: null,
      cwd: '/tmp/test',
      registeredAt: 100_000,
      spawnedAt: 100_000,
      baseline: null,
      launch: null,
      deadlineAt: null,
      startupUnconfirmed: false,
      sharedTree: false,
      exit: null,
      recoveryReportId: null,
      reportReadyAt: null,
      runtimeStatus: 'starting',
      endReason: null,
      reportId: null,
      seq: null,
      finalizedAt: null,
    }
    state.entries[entryId] = entry

    const apiSessionMock = vi.fn().mockResolvedValue({
      id: 'exec_child_1',
      processStatus: 'starting',
    })

    const engine = new Engine({
      homeDir: '/tmp/test',
      paths: dummyPaths,
      machineId: 'host1',
      state,
      journal,
      outbox,
      api: () => ({ session: apiSessionMock }) as never,
      now,
      timing: {
        startupPollMs: 500,
        startupWindowMs: 5000,
      },
      log: () => {},
    })

    // Advance time past startupWindowMs (e.g. +6000ms)
    currentTime += 6000

    // Calling private watchProcess (by invoking tick or checking processes)
    // We can access private watchProcess via tick
    // @ts-expect-error accessing private method for test
    await engine.watchStartup(entry, currentTime)

    expect(entry.startupUnconfirmed).toBe(true)
    expect(outboxEnqueue).toHaveBeenCalledWith(
      'ru:exec_child_1:unconfirmed',
      'exec_child_1',
      {
        kind: 'runtime-update',
        body: { metadata: { startupUnconfirmed: true } },
      }
    )
  })
})
