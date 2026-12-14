import { z } from 'zod'

export const CALENDAR_PREFERENCES_KEY = 'calendar.personalDisplay'
export const CALENDAR_LANGUAGE_OPTIONS = {
  'en-US': 'English (US)',
  'en-GB': 'English (UK)',
  'en-JM': 'English (Jamaica)',
  es: 'Español',
  fr: 'Français',
  'pt-BR': 'Português (Brasil)',
} as const

export const calendarPreferencesSchema = z.strictObject({
  weekStart: z.number().int().min(0).max(6),
  locale: z.enum(
    Object.keys(CALENDAR_LANGUAGE_OPTIONS) as [
      keyof typeof CALENDAR_LANGUAGE_OPTIONS,
      ...(keyof typeof CALENDAR_LANGUAGE_OPTIONS)[],
    ]
  ),
  timeZone: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((value) => {
      try {
        // Require an IANA name (including UTC), not a changing fixed offset.
        return (
          /^[\w/+.-]+$/.test(value) &&
          !/^[+-]/.test(value) &&
          Boolean(
            new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions()
              .timeZone
          )
        )
      } catch {
        return false
      }
    }, 'Choose a valid time zone.'),
  dateStyle: z.enum(['default', 'short', 'long', 'iso']),
  hourCycle: z.enum(['24', '12']),
})

export type CalendarPreferences = z.infer<typeof calendarPreferencesSchema>
export const DEFAULT_CALENDAR_PREFERENCES: CalendarPreferences = {
  weekStart: 1,
  locale: 'en-US',
  timeZone: 'UTC',
  dateStyle: 'default',
  hourCycle: '24',
}
