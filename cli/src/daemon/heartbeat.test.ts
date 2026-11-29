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
})
