import { z } from 'zod'

export const VIEW_PREFERENCES_KEY = 'views.personal'
export const viewRefSchema = z
  .string()
  .max(160)
  .regex(/^(system|saved):[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
export const resourceKeySchema = z
  .string()
  .max(160)
  .regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$/)
export const MAX_PINNED_VIEWS = 10
export const viewPreferenceSchema = z.strictObject({
  defaultViewRef: viewRefSchema.nullable(),
  favoriteViewRefs: z.array(viewRefSchema).max(100),
  pinnedViewRefs: z.array(viewRefSchema).max(MAX_PINNED_VIEWS).optional(),
})
export type ViewPreference = z.infer<typeof viewPreferenceSchema>
export const EMPTY_VIEW_PREFERENCE: ViewPreference = {
  defaultViewRef: null,
  favoriteViewRefs: [],
}
export const viewPreferenceMapSchema = z
  .record(resourceKeySchema, viewPreferenceSchema)
  .refine(
    (map) => Object.keys(map).length <= 100,
    'At most 100 resources are supported.'
  )
