import { z } from 'zod'
import {
  manualProjectIdentitySchema,
  projectIdentityObservationSchema,
  projectLogoUploadSchema,
} from '@876/projects/project-identity'

export const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const projectParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})
export const projectLogoParamsSchema = projectParamsSchema.extend({
  fileId: z.string().min(1).max(100),
})

export const memberParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
  userId: z.string().trim().min(1),
})

export const projectStatusSchema = z.enum([
  'planned',
  'active',
  'paused',
  'completed',
  'canceled',
])

export const projectHealthSchema = z.enum([
  'no-signal',
  'on-track',
  'at-risk',
  'off-track',
])

export const projectPrioritySchema = z.enum([
  'none',
  'low',
  'medium',
  'high',
  'urgent',
])

export const datePrecisionSchema = z.enum([
  'year',
  'half',
  'quarter',
  'month',
  'day',
])

export const projectVisibilitySchema = z.enum(['organization', 'private'])

export const projectMemberRoleSchema = z.enum(['lead', 'editor', 'member', 'viewer'])

export const listProjectsQuerySchema = z
  .strictObject({
    status: projectStatusSchema.optional(),
    visibility: projectVisibilitySchema.optional(),
    lead: z.string().trim().min(1).optional(),
    memberUserId: z.string().trim().min(1).optional(),
    q: z.string().trim().min(1).optional(),
    view: z.string().trim().min(1).optional(),
    filter: z.string().min(1).optional(),
    sort: z.string().trim().min(1).optional(),
    include_archived: z.enum(['true', 'false']).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    starting_after: z.string().trim().min(1).optional(),
    ending_before: z.string().trim().min(1).optional(),
  })
  .refine((query) => !(query.starting_after && query.ending_before), {
    message: 'starting_after and ending_before are mutually exclusive',
  })

/** Counts per standard view, or per value of `group` within one view. */
export const projectCountsQuerySchema = z.strictObject({
  view: z.string().trim().min(1).optional(),
  filter: z.string().min(1).optional(),
  views: z.string().trim().min(1).optional(),
  group: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).optional(),
})

export const dependencyConflictModeSchema = z.enum(['off', 'advisory', 'strict'])

export const defaultDependencySatisfiedWhenSchema = z.enum([
  'completed',
  'merged',
  'deployed',
  'accepted',
])

export const createProjectBodySchema = z.strictObject({
  identity: manualProjectIdentitySchema.nullable().optional(),
  leadTeamId: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).max(120),
  key: z.string().trim().optional(),
  description: z.string().trim().nullable().optional(),
  leadUserId: z.string().trim().nullable().optional(),
  visibility: projectVisibilitySchema.optional(),
  status: projectStatusSchema.optional(),
  health: projectHealthSchema.optional(),
  priority: projectPrioritySchema.optional(),
  dependencyConflictMode: dependencyConflictModeSchema.optional(),
  defaultDependencySatisfiedWhen: defaultDependencySatisfiedWhenSchema.optional(),
  updateCadence: z.enum(['off', 'weekly', 'biweekly', 'monthly']).optional(),
  startDate: z.number().int().nullable().optional(),
  targetDate: z.number().int().nullable().optional(),
  startDatePrecision: datePrecisionSchema.optional(),
  targetDatePrecision: datePrecisionSchema.optional(),
  customerId: z.string().trim().nullable().optional(),
  defaultWorkItemTypeId: z.string().trim().min(1).nullable().optional(),
  position: z.number().int().optional(),
})

export const updateProjectBodySchema = z
  .strictObject({
    identity: manualProjectIdentitySchema.nullable().optional(),
    identityObservation: projectIdentityObservationSchema.optional(),
    refreshIdentity: z.literal(true).optional(),
    expectedRevision: z.number().int().min(0).optional(),
    archived: z.boolean().optional(),
    name: z.string().trim().min(1).max(120).optional(),
    key: z.string().trim().optional(),
    description: z.string().trim().nullable().optional(),
    leadUserId: z.string().trim().nullable().optional(),
    visibility: projectVisibilitySchema.optional(),
    status: projectStatusSchema.optional(),
    health: projectHealthSchema.optional(),
    priority: projectPrioritySchema.optional(),
    dependencyConflictMode: dependencyConflictModeSchema.optional(),
    defaultDependencySatisfiedWhen: defaultDependencySatisfiedWhenSchema.optional(),
    updateCadence: z.enum(['off', 'weekly', 'biweekly', 'monthly']).optional(),
    startDate: z.number().int().nullable().optional(),
    targetDate: z.number().int().nullable().optional(),
    startDatePrecision: datePrecisionSchema.optional(),
    targetDatePrecision: datePrecisionSchema.optional(),
    customerId: z.string().trim().nullable().optional(),
    defaultWorkItemTypeId: z.string().trim().min(1).nullable().optional(),
    position: z.number().int().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })

export const updateProjectWithLogoBodySchema =
  updateProjectBodySchema.safeExtend({
    logo: projectLogoUploadSchema.nullable().optional(),
  })

export const addMemberBodySchema = z.strictObject({
  userId: z.string().trim().min(1),
  role: projectMemberRoleSchema.optional(),
})

export const projectLabelsBodySchema = z.strictObject({
  labelIds: z.array(z.string().trim().min(1)).max(50),
  expectedRevision: z.number().int().nonnegative().optional(),
})

export const progressParamsSchema = projectParamsSchema.extend({
  dimension: z.enum(['work', 'runs', 'verification', 'documentation']),
})

export const progressDrilldownQuerySchema = z.strictObject({
  bucket: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
})

export const progressHistoryQuerySchema = z.strictObject({
  days: z.coerce.number().int().min(1).max(180).optional(),
})

export type ProjectStatus = z.infer<typeof projectStatusSchema>
export type ProjectPriority = z.infer<typeof projectPrioritySchema>
export type ProjectHealth = z.infer<typeof projectHealthSchema>
export type ProjectVisibility = z.infer<typeof projectVisibilitySchema>
export type ProjectMemberRole = z.infer<typeof projectMemberRoleSchema>
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>
export type CreateProjectBody = z.infer<typeof createProjectBodySchema>
export type UpdateProjectBody = z.infer<typeof updateProjectWithLogoBodySchema>
export type AddMemberBody = z.infer<typeof addMemberBodySchema>
