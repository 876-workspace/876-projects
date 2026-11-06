import { z } from 'zod'

export const teamCycleSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  durationWeeks: z.number().int().min(1).max(8),
  cooldownWeeks: z.number().int().min(0).max(2),
  startWeekday: z.number().int().min(0).max(6),
  timezone: z.string().refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value })
      return true
    } catch {
      return false
    }
  }, 'Invalid timezone'),
  upcomingCount: z.number().int().min(1).max(6),
  autoAddActiveIssues: z.boolean(),
  rollover: z.boolean(),
})
export type TeamCycleSettingsInput = z.infer<typeof teamCycleSettingsSchema>
