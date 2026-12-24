import { describe, expect, it } from 'vitest'
import {
  DEFAULT_KEEP_ALIVE_SETTINGS,
  keepAliveSettingsSchema,
} from './accounts.js'

describe('account keep-alive settings', () => {
  it.each(['24:00', '12:60', '9:00', '12:00Z'])(
    'rejects invalid local time %s',
    (time) => {
      expect(
        keepAliveSettingsSchema.safeParse({
          ...DEFAULT_KEEP_ALIVE_SETTINGS,
          schedule: [time],
        }).success
      ).toBe(false)
    }
  )
})
