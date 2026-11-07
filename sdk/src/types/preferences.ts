import { z } from 'zod'

export const preferenceScopeTypeSchema = z.enum([
  'organization',
  'team',
  'project',
])
export type PreferenceScopeType = z.infer<typeof preferenceScopeTypeSchema>

/** Narrowest scope wins; index is the precedence rank. */
export const PREFERENCE_SCOPE_RANK: Record<PreferenceScopeType, number> = {
  organization: 0,
  team: 1,
  project: 2,
}

/** A stored override. Absent rows mean "inherit". */
export const preferenceValueSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  key: z.string(),
  scopeType: preferenceScopeTypeSchema,
  scopeId: z.string(),
  value: z.unknown(),
  locked: z.boolean(),
  updatedBy: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export type PreferenceValue = z.infer<typeof preferenceValueSchema>

export const preferenceSourceSchema = z.enum([
  'default',
  'organization',
  'team',
  'project',
])

export const resolvedPreferenceSchema = z.object({
  key: z.string(),
  value: z.unknown(),
  source: preferenceSourceSchema,
  sourceScopeId: z.string().nullable(),
  /** True when a broader locked value overrode a narrower one. */
  lockedBy: preferenceScopeTypeSchema.nullable(),
})
export type ResolvedPreference = z.infer<typeof resolvedPreferenceSchema>

export const preferenceContextSchema = z.object({
  projectId: z.string().min(1).optional(),
  teamIds: z.array(z.string().min(1)).default([]),
})
export type PreferenceContext = z.input<typeof preferenceContextSchema>

export const preferenceWriteInputSchema = z
  .object({
    scopeType: preferenceScopeTypeSchema,
    scopeId: z.string().min(1),
    value: z.unknown(),
    locked: z.boolean().default(false),
  })
  .strict()
export type PreferenceWriteInput = z.input<typeof preferenceWriteInputSchema>

export const preferenceDeleteInputSchema = z
  .object({
    scopeType: preferenceScopeTypeSchema,
    scopeId: z.string().min(1),
  })
  .strict()
export type PreferenceDeleteInput = z.infer<typeof preferenceDeleteInputSchema>
