import { describe, expect, it } from 'vitest'
import { DEFAULT_KEEP_ALIVE_SETTINGS, keepAliveSettingsSchema } from './accounts.js'

describe('account keep-alive settings', () => {
  it('defaults to off without selecting a model', () => {
    expect(keepAliveSettingsSchema.parse(DEFAULT_KEEP_ALIVE_SETTINGS)).toEqual({
      enabled: false, policy: 'after-reset', model: null, effort: null, schedule: [],
    })
  })

  it.each(['after-reset', 'schedule', 'before-work'])('accepts the %s policy', (policy) => {
    expect(keepAliveSettingsSchema.safeParse({
      enabled: true, policy, model: 'example-model', effort: null, schedule: ['00:00', '23:59'],
    }).success).toBe(true)
  })

  it.each(['24:00', '12:60', '9:00', '12:00Z'])('rejects invalid local time %s', (time) => {
    expect(keepAliveSettingsSchema.safeParse({
      ...DEFAULT_KEEP_ALIVE_SETTINGS, schedule: [time],
    }).success).toBe(false)
  })
})
