import { z } from 'zod'

export const viewRefSchema = z
  .string()
  .max(160)
  .regex(/^(system|saved):[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
export const resourceKeySchema = z
  .string()
  .max(160)
  .regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$/)
export const viewPreferenceSchema = z.strictObject({
  defaultViewRef: viewRefSchema.nullable(),
  favoriteViewRefs: z.array(viewRefSchema).max(100),
})
export type ViewPreference = z.infer<typeof viewPreferenceSchema>

export function viewPreferenceCookie(resource: string) {
  return `projects-view-${resource}`
}
