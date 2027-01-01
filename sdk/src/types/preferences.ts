import { z } from 'zod'

export const preferenceScopeTypeSchema = z.enum([
  'organization',
  'team',
  'project',
  'user',
])
export type PreferenceScopeType = z.infer<typeof preferenceScopeTypeSchema>

/** Narrowest scope wins; index is the precedence rank. A broader lock still wins. */
export const PREFERENCE_SCOPE_RANK: Record<PreferenceScopeType, number> = {
  organization: 0,
  team: 1,
  project: 2,
  user: 3,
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
  revision: z.number().int().positive(),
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
  'user',
  'edition',
])
export type PreferenceSource = z.infer<typeof preferenceSourceSchema>

export const resolvedPreferenceSchema = z.object({
  key: z.string(),
  value: z.unknown(),
  source: preferenceSourceSchema,
  sourceScopeId: z.string().nullable(),
  /** True when a broader locked value overrode a narrower one. */
  lockedBy: z
    .union([preferenceScopeTypeSchema, z.literal('edition')])
    .nullable(),
  /** Revision of the winning stored value; null when the default applies. */
  revision: z.number().int().positive().nullable(),
  enforced: z.boolean(),
})
export type ResolvedPreference = z.infer<typeof resolvedPreferenceSchema>

/** The settings of a read, and the keys it asked for that this API does not define. */
export const preferenceListSchema = z.object({
  preferences: z.array(resolvedPreferenceSchema),
  unknownKeys: z.array(z.string()),
})
export type PreferenceList = z.infer<typeof preferenceListSchema>

export const preferenceContextSchema = z.object({
  userId: z.string().min(1).optional(),
  projectId: z.string().min(1).optional(),
  teamIds: z.array(z.string().min(1)).default([]),
  keys: z.array(z.string().min(1)).max(100).optional(),
})
export type PreferenceContext = z.input<typeof preferenceContextSchema>

export const preferenceWriteInputSchema = z
  .object({
    scopeType: preferenceScopeTypeSchema,
    scopeId: z.string().min(1),
    value: z.unknown(),
    locked: z.boolean().default(false),
    /** Optimistic concurrency: the revision you read; 0 when you expect no stored value. */
    expectedRevision: z.number().int().nonnegative().optional(),
  })
  .strict()
export type PreferenceWriteInput = z.input<typeof preferenceWriteInputSchema>

export const preferenceDeleteInputSchema = z
  .object({
    scopeType: preferenceScopeTypeSchema,
    scopeId: z.string().min(1),
    expectedRevision: z.number().int().positive().optional(),
  })
  .strict()
export type PreferenceDeleteInput = z.infer<typeof preferenceDeleteInputSchema>

export const preferenceAuditSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  key: z.string(),
  scopeType: preferenceScopeTypeSchema,
  scopeId: z.string(),
  action: z.enum(['set', 'clear']),
  previousValue: z.unknown().nullable(),
  value: z.unknown().nullable(),
  locked: z.boolean(),
  revision: z.number().int().positive(),
  actorUserId: z.string().nullable(),
  actorAppId: z.string().nullable(),
  createdAt: z.number().int(),
})
export type PreferenceAudit = z.infer<typeof preferenceAuditSchema>
