import { z } from 'zod'

export const PERSONAL_THEME_KEY = 'appearance.personalTheme'
export const themeBaseSchema = z.enum(['light', 'dark', 'system'])
export const themeAccentSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .transform((value) => value.toLowerCase())
export const personalThemeSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('light') }),
  z.strictObject({ mode: z.literal('dark') }),
  z.strictObject({ mode: z.literal('system') }),
  z.strictObject({
    mode: z.literal('custom'),
    base: themeBaseSchema,
    accent: themeAccentSchema,
  }),
])
export type PersonalTheme = z.infer<typeof personalThemeSchema>
export const DEFAULT_PERSONAL_THEME: PersonalTheme = { mode: 'system' }
