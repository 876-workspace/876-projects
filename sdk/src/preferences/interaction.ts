import { z } from 'zod'

export const INTERACTION_PREFERENCES_KEY = 'interaction.personalControls'
export const interactionPreferencesSchema = z.strictObject({
  shortcuts: z.boolean(),
  /** Show the AI usage ring in the header. */
  usageRing: z.boolean().default(true),
  commentSend: z.enum(['button', 'enter', 'modifier']),
  commentLinks: z.enum(['standard', 'underlined']),
  commentCaret: z.enum(['standard', 'emphasized']),
})
export type InteractionPreferences = z.infer<
  typeof interactionPreferencesSchema
>

export const DEFAULT_INTERACTION_PREFERENCES: InteractionPreferences = {
  shortcuts: true,
  usageRing: true,
  commentSend: 'button',
  commentLinks: 'standard',
  commentCaret: 'standard',
}
