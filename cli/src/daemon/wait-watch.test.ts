import { expect, it, vi } from 'vitest'
import type { DaemonClient, DaemonEvent } from '@876/projects/agent-daemon'
import type { AgentSession } from '@876/projects'
import { commandWait, commandWatch } from './commands.js'
import type { DaemonApi } from './api.js'

const env = { homeDir: '/tmp' } as never
const parent = 'exec_parent'
const fresh: DaemonEvent = {
  seq: 12,
  executionId: 'exec_fresh',
  parentExecutionId: parent,
  runtimeStatus: 'exited',
  endReason: 'completed',
  reportId: 'rep_fresh',
}
const stale = {
  id: 'exec_old',
  parentId: parent,
  state: 'ended',
  outcome: 'failed',
  endedAt: new Date(1000).toISOString(),
  processStatus: 'startup_failed',
} as AgentSession

it('forwards a since-now cutoff on wait and returns only the next event', async () => {
  const call = vi.fn(async () => ({ event: fresh }))
  const log = vi.fn()
  const result = await commandWait(
    env,
    { log },
    ['--any', '--parent', parent, '--since', 'now', '--json'],
    {
      client: { call } as unknown as DaemonClient,
      api: null,
      now: () => 10000,
      machineId: null,
      inactivityTimeoutMs: 0,
    }
  )
  expect(result).toBe(0)
  expect(call).toHaveBeenCalledExactlyOnceWith(
    'events.next',
    {
      parentExecutionId: parent,
      timeoutMs: 0,
      sinceMs: 10000,
    },
    2000
  )
  expect(JSON.parse(log.mock.calls[0]![0])).toMatchObject({
    fleetContext: { accounts: expect.any(Array), machines: expect.any(Array) },
    executionId: 'exec_fresh',
  })
})

it('waits for future workers despite an initially unavailable API and historical terminal state', async () => {
  const session = vi.fn(async () => ({ children: [stale] }))
  session.mockRejectedValueOnce(new Error('API unavailable at startup'))
  let reads = 0
  const call = vi.fn(async (method) => {
    if (method === 'events.next') {
      reads += 1
      return { event: reads === 3 ? fresh : null }
    }
    if (method === 'status') return { processes: [] }
    throw new Error(method)
  })
  const log = vi.fn()
  const result = await commandWait(
    env,
    { log },
    ['--any', '--parent', parent, '--since', 'now', '--json'],
    {
      client: { call } as unknown as DaemonClient,
      api: { wholeSession: session } as unknown as DaemonApi,
      now: () => 10000,
      machineId: null,
      inactivityTimeoutMs: 0,
      checkAccountQuota: async () => null,
    }
  )
  expect(result).toBe(0)
  expect(reads).toBe(3)
  expect(JSON.parse(log.mock.calls[0]![0])).toMatchObject({
    executionId: 'exec_fresh',
  })
})

it('watches terminal events with an independent cursor and does not consume wait events', async () => {
  const call = vi.fn(async (method) => {
    if (method === 'status') return { processes: [] }
    if (method === 'events.next') return { event: fresh }
    throw new Error(method)
  })
  const log = vi.fn()
  const result = await commandWatch(
    env,
    { log },
    ['--parent', parent, '--timeout', '0', '--json'],
    {
      client: { call } as unknown as DaemonClient,
      api: null,
      now: () => 10000,
    }
  )
  expect(result).toBe(0)
  expect(call).toHaveBeenCalledWith(
    'events.next',
    {
      parentExecutionId: parent,
      timeoutMs: 0,
      sinceMs: 10000,
      after: 0,
      consume: false,
    },
    2000
  )
  expect(JSON.parse(log.mock.calls[0]![0])).toMatchObject({
    kind: 'worker',
    executionId: 'exec_fresh',
  })
})
