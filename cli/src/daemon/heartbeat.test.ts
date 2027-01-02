import { describe, expect, it, vi } from 'vitest'
import { queueHeartbeats } from './heartbeat.js'
import type { Outbox } from './outbox.js'
import type { Entry } from './state.js'

describe('daemon heartbeat', () => {
  it('heartbeats the machine even when no executions are running', async () => {
    const machine = vi.fn().mockResolvedValue(undefined)
    await queueHeartbeats(
      [],
      { enqueue: vi.fn() } as unknown as Outbox,
      vi.fn(),
      1,
      machine
    )
    expect(machine).toHaveBeenCalledOnce()
  })
  it('keeps execution heartbeats and tenth-tick usage capture', async () => {
    const enqueue = vi.fn(),
      usage = vi.fn(),
      machine = vi.fn()
    const active = { phase: 'running', executionId: 'execution' } as Entry
    const ended = { phase: 'finalized', executionId: 'ended' } as Entry
    await queueHeartbeats(
      [active, ended],
      { enqueue } as unknown as Outbox,
      usage,
      10,
      machine
    )
    expect(enqueue).toHaveBeenCalledExactlyOnceWith(
      'heartbeat:execution',
      'execution',
      { kind: 'runtime-update', body: { heartbeat: true } },
      true
    )
    expect(usage).toHaveBeenCalledExactlyOnceWith(active)
    expect(machine).toHaveBeenCalledOnce()
  })
  it('leaves out an observed process that the mirror reports', async () => {
    const enqueue = vi.fn(),
      usage = vi.fn()
    const running = { phase: 'running' } as Entry
    await queueHeartbeats(
      [
        { ...running, executionId: 'observed', managed: false },
        { ...running, executionId: 'unmirrored', managed: false },
        { ...running, executionId: 'worker', managed: true },
      ],
      { enqueue } as unknown as Outbox,
      usage,
      10,
      undefined,
      (executionId) => executionId !== 'unmirrored'
    )
    expect(enqueue.mock.calls.map((call) => call[1])).toEqual([
      'unmirrored',
      'worker',
    ])
    // Usage is still read for every one of them.
    expect(usage).toHaveBeenCalledTimes(3)
  })
  it('heartbeats each execution only every fifth tick', async () => {
    const enqueue = vi.fn()
    const active = { phase: 'running', executionId: 'execution' } as Entry
    const machine = vi.fn()
    for (const tick of [1, 2, 3, 4, 5, 6])
      await queueHeartbeats(
        [active],
        { enqueue } as unknown as Outbox,
        vi.fn(),
        tick,
        machine
      )
    expect(enqueue).toHaveBeenCalledTimes(1)
    expect(machine).toHaveBeenCalledTimes(6)
  })
})
