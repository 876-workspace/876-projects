import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MAX_CONCURRENT_RECONCILES,
  resetReconcileScheduleForTests,
  scheduleReconcile,
} from '../code.reconcile-schedule.js'

beforeEach(resetReconcileScheduleForTests)

describe('scheduleReconcile', () => {
  it('runs once per pull request per cooldown', () => {
    const run = vi.fn().mockResolvedValue(undefined)
    expect(scheduleReconcile('a', run, 1000)).toBe(true)
    expect(scheduleReconcile('a', run, 2000)).toBe(false)
    expect(scheduleReconcile('a', run, 70_000)).toBe(true)
    expect(run).toHaveBeenCalledTimes(2)
  })
  it('caps concurrent runs and swallows failures', async () => {
    const pending = () => new Promise<void>(() => undefined)
    for (let i = 0; i < MAX_CONCURRENT_RECONCILES; i++)
      expect(scheduleReconcile(`k${i}`, pending, 0)).toBe(true)
    expect(scheduleReconcile('extra', pending, 0)).toBe(false)
    resetReconcileScheduleForTests()
    expect(
      scheduleReconcile('x', () => Promise.reject(new Error('x')), 0)
    ).toBe(true)
    await Promise.resolve()
  })
})
