import { describe, expect, it } from 'vitest'
import {
  DEFAULT_STARTUP_NOTICE_MS,
  workerStartupNotice,
} from './startup-notice.js'
import { formatStartupNotice } from './format.js'

describe('Worker startup advisory', () => {
  it('does not report before the deadline, for unknown time, or when disabled', () => {
    const base = {
      phase: 'queued' as const,
      since: 1000,
      now: 1000 + DEFAULT_STARTUP_NOTICE_MS,
    }
    expect(workerStartupNotice({ ...base, now: base.now - 1 })).toBeNull()
    expect(workerStartupNotice({ ...base, since: null })).toBeNull()
    expect(workerStartupNotice({ ...base, deadlineMs: 0 })).toBeNull()
  })
  it('reports the concrete queue blocker and position without calling it a crash', () => {
    const notice = workerStartupNotice({
      phase: 'queued',
      since: 0,
      now: 120000,
      reasonCode: 'worker-limit',
      detail: 'Worker limit 1/1',
      queuePosition: 2,
    })
    expect(notice).toEqual({
      phase: 'queued',
      since: 0,
      elapsedMs: 120000,
      reasonCode: 'worker-limit',
      detail: 'Worker limit 1/1',
      queuePosition: 2,
    })
    expect(formatStartupNotice('exec', notice!)).toContain(
      'queued, 2m 0s, queue #2'
    )
  })
  it('separates a launched process without an observer from an unadmitted worker', () => {
    expect(
      workerStartupNotice({ phase: 'starting', since: 0, now: 120000 })
    ).toMatchObject({ reasonCode: 'observer-not-seen' })
    expect(
      workerStartupNotice({
        phase: 'starting',
        since: 0,
        now: 120000,
        observerRefused: true,
      })
    ).toMatchObject({ reasonCode: 'observer-refused' })
    expect(
      workerStartupNotice({ phase: 'queued', since: 0, now: 120000 })
    ).toMatchObject({ reasonCode: 'admission-not-confirmed' })
  })
})
