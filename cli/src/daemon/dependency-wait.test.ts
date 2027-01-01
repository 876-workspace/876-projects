import { describe, expect, it, vi } from 'vitest'

import type { DelegationApi } from './delegations.js'
import { waitForWorkers } from './dependency-wait.js'

function api(
  read: (id: string) => { finishedAt: number | null; status: string }
) {
  const retrieve = vi.fn(async (_org: string, id: string) => ({
    data: read(id),
    error: null,
  }))
  return {
    retrieve,
    api: {
      organizationId: 'org',
      projects: { delivery: { executions: { retrieve } } },
    } as unknown as DelegationApi,
  }
}

function clock() {
  let at = 0
  return {
    now: () => at,
    sleep: vi.fn(async (ms: number) => {
      at += ms
    }),
    elapsed: () => at,
  }
}

describe('waiting for the workers of --after', () => {
  // A worker that finished has no Rex block left, and one of another machine
  // never had one here: only Projects knows about both.
  it('starts at once after workers that ended before', async () => {
    const worker = api(() => ({ finishedAt: 5, status: 'completed' }))
    const time = clock()
    await waitForWorkers({
      api: worker.api,
      after: ['agex_here', 'agex_elsewhere'],
      now: time.now,
      sleep: time.sleep,
    })
    expect(time.sleep).not.toHaveBeenCalled()
  })

  it('stops the launch when a worker it follows failed', async () => {
    const worker = api(() => ({ finishedAt: 5, status: 'failed' }))
    await expect(
      waitForWorkers({ api: worker.api, after: ['agex_a'] })
    ).rejects.toMatchObject({ kind: 'dependency-failed' })
  })

  it('gives up after the longest wait', async () => {
    const worker = api(() => ({ finishedAt: null, status: 'running' }))
    const time = clock()
    await expect(
      waitForWorkers({
        api: worker.api,
        after: ['agex_a'],
        maxWaitMs: 90_000,
        now: time.now,
        sleep: time.sleep,
      })
    ).rejects.toMatchObject({
      kind: 'max-wait',
      message: expect.stringContaining('90s for agex_a'),
    })
    expect(time.elapsed()).toBe(90_000)
  })
})
