import { describe, expect, it, vi } from 'vitest'

import { PhaseTimeoutError, withPhaseDeadline } from './phase-deadline.js'

describe('withPhaseDeadline', () => {
  it('returns the result and prints nothing for a fast step', async () => {
    const notify = vi.fn()
    await expect(
      withPhaseDeadline('reading credentials', async () => 7, { notify })
    ).resolves.toBe(7)
    expect(notify).not.toHaveBeenCalled()
  })

  it('names the step it is waiting on once it runs slow', async () => {
    const notify = vi.fn()
    await expect(
      withPhaseDeadline(
        'finding the calling execution',
        () => new Promise((resolve) => setTimeout(() => resolve('ok'), 60)),
        { noticeMs: 20, timeoutMs: 500, notify }
      )
    ).resolves.toBe('ok')
    expect(notify).toHaveBeenCalledWith(
      'eight76 delegate: finding the calling execution…'
    )
  })

  it('fails with a named error when a step never settles', async () => {
    const started = Date.now()
    const error = await withPhaseDeadline(
      'connecting to the local daemon',
      () => new Promise<never>(() => {}),
      { noticeMs: 10, timeoutMs: 50, notify: () => {} }
    ).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(PhaseTimeoutError)
    expect((error as Error).message).toContain(
      'while connecting to the local daemon'
    )
    expect((error as Error).message).toContain('Nothing was started')
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('passes a failing step through unchanged', async () => {
    await expect(
      withPhaseDeadline('x', async () => Promise.reject(new Error('boom')), {
        notify: () => {},
      })
    ).rejects.toThrow('boom')
  })
})
