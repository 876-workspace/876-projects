import { describe, expect, it, vi } from 'vitest'
import type { DelegationApi } from './delegations.js'
import { confirmLaunch, markLaunchFailed } from './launch-confirmation.js'

function clock() {
  let t = 0
  return { now: () => t, sleep: async (ms: number) => void (t += ms) }
}

describe('confirmLaunch', () => {
  it('returns running with the pid once the process is running', async () => {
    const retrieve = vi
      .fn()
      .mockResolvedValueOnce({ data: { processStatus: 'starting' } })
      .mockResolvedValue({
        data: {
          processStatus: 'running',
          runtime: { pid: 42, machineId: 'm' },
        },
      })
    const result = await confirmLaunch({
      retrieve,
      timeoutMs: 5000,
      local: true,
      pidAlive: () => true,
      ...clock(),
    })
    expect(result).toMatchObject({ status: 'running', pid: 42, machine: 'm' })
  })

  it('confirms a connected worker with a live local pid', async () => {
    const result = await confirmLaunch({
      retrieve: async () => ({
        data: {
          processStatus: 'connected',
          runtime: { pid: 42, machineId: 'm' },
        },
      }),
      timeoutMs: 2000,
      local: true,
      pidAlive: (pid) => pid === 42,
      ...clock(),
    })
    expect(result).toMatchObject({ status: 'running', pid: 42, machine: 'm' })
  })

  it('does not confirm a dead connected worker', async () => {
    const result = await confirmLaunch({
      retrieve: async () => ({
        data: { processStatus: 'connected', runtime: { pid: 42 } },
      }),
      timeoutMs: 2000,
      local: true,
      pidAlive: () => false,
      ...clock(),
    })
    expect(result.status).toBe('unconfirmed')
  })

  it('treats a missing local pid as not running', async () => {
    const result = await confirmLaunch({
      retrieve: async () => ({
        data: { processStatus: 'running', runtime: { pid: 42 } },
      }),
      timeoutMs: 2000,
      local: true,
      pidAlive: () => false,
      ...clock(),
    })
    expect(result.status).toBe('unconfirmed')
  })

  it('trusts the recorded pid on another machine', async () => {
    const result = await confirmLaunch({
      retrieve: async () => ({
        data: { processStatus: 'running', runtime: { pid: 42 } },
      }),
      timeoutMs: 2000,
      local: false,
      pidAlive: () => false,
      ...clock(),
    })
    expect(result.status).toBe('running')
  })

  it.each([
    [
      {
        launchFailed: true,
        endReason: { reason: 'startup_failed', detail: 'no model' },
      },
      'startup_failed: no model',
    ],
    [
      { processStatus: 'startup_failed', summary: 'Never connected' },
      'Never connected',
    ],
    [
      {
        processStatus: 'exited',
        endReason: { reason: 'crashed', detail: null },
      },
      'crashed',
    ],
    [
      { processStatus: 'startup_failed', title: 'Review the code' },
      'startup-failed: The worker ended before it connected. The launcher reported no detail.',
    ],
    [{ state: 'ended', summary: 'Ended early' }, 'Ended early'],
  ])('reports a failed start for %j', async (session, reason) => {
    const result = await confirmLaunch({
      retrieve: async () => ({ data: session }),
      timeoutMs: 5000,
      local: true,
      ...clock(),
    })
    expect(result).toEqual({ status: 'failed', reason })
  })

  const running = {
    processStatus: 'running',
    runtime: { pid: 42, machineId: 'm' },
  }
  it.each([
    [
      'ends at once without a report',
      { state: 'ended', summary: 'Ended early' },
      'failed',
    ],
    [
      'ends at once after filing its report',
      { state: 'ended', report: { synthetic: false } },
      'running',
    ],
    ['is still running', running, 'running'],
  ])('watches a running worker that %s', async (_case, later, status) => {
    const result = await confirmLaunch({
      retrieve: vi
        .fn()
        .mockResolvedValueOnce({ data: running })
        .mockResolvedValue({ data: later }),
      timeoutMs: 30_000,
      settleMs: 15_000,
      local: true,
      pidAlive: () => true,
      ...clock(),
    })
    expect(result.status).toBe(status)
  })

  it('times out unconfirmed and keeps polling through errors', async () => {
    const retrieve = vi.fn().mockRejectedValue(new Error('offline'))
    const result = await confirmLaunch({
      retrieve,
      timeoutMs: 2000,
      local: true,
      ...clock(),
    })
    expect(result).toMatchObject({ status: 'unconfirmed' })
    expect(retrieve.mock.calls.length).toBeGreaterThan(1)
  })

  it('skips the check when the timeout is 0', async () => {
    const retrieve = vi.fn()
    expect(
      await confirmLaunch({ retrieve, timeoutMs: 0, local: true })
    ).toEqual({ status: 'skipped' })
    expect(retrieve).not.toHaveBeenCalled()
  })
})

describe('markLaunchFailed', () => {
  const api = (runtimeUpdate: () => Promise<unknown>) =>
    ({
      organizationId: 'org',
      projects: { delivery: { delegation: { runtimeUpdate } } },
    }) as unknown as DelegationApi

  // An answer with an error was not read, so the execution stayed open and
  // nobody heard of it.
  it('tries again, and says when Projects never stored the end', async () => {
    const refused = vi.fn(async () => ({ error: { message: 'unavailable' } }))
    await expect(
      markLaunchFailed(api(refused), 'agex_a', null, 'no tool', [0, 0])
    ).resolves.toEqual({ ok: false, error: 'unavailable' })
    expect(refused).toHaveBeenCalledTimes(3)

    const recovers = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ error: null })
    await expect(
      markLaunchFailed(api(recovers), 'agex_a', null, 'no tool', [0, 0])
    ).resolves.toEqual({ ok: true })
  })
})
