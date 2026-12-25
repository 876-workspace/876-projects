import {
  INITIATIVE_DATE_PRECISIONS,
  INITIATIVE_HEALTHS,
  INITIATIVE_PRIORITIES,
  INITIATIVE_STATUSES,
} from '@876/projects/contracts'
import { z } from 'zod'

import { createProjectBodySchema } from '../projects/projects.schemas.js'

const id = z.string().trim().min(1)

export const organizationParamsSchema = z.strictObject({ organizationId: id })
export const initiativeParamsSchema = z.strictObject({
  organizationId: id,
  initiativeId: id,
})
export const initiativeProjectParamsSchema = initiativeParamsSchema.extend({
  projectId: id,
})
export const projectInitiativesParamsSchema = z.strictObject({
  organizationId: id,
  projectId: id,
})

const status = z.enum(INITIATIVE_STATUSES)
const health = z.enum(INITIATIVE_HEALTHS)
const priority = z.enum(INITIATIVE_PRIORITIES)
const precision = z.enum(INITIATIVE_DATE_PRECISIONS)
const optionalText = z.string().trim().max(20000).nullable().optional()

export const listInitiativesQuerySchema = z.strictObject({
  status: status.optional(),
  health: health.optional(),
  priority: priority.optional(),
  ownerUserId: id.optional(),
  leadTeamId: id.optional(),
  labelId: id.optional(),
  projectId: id.optional(),
  /** An Initiative id, or `none` for root Initiatives. */
  parentInitiativeId: id.optional(),
  targetDateFrom: z.coerce.number().int().optional(),
  targetDateTo: z.coerce.number().int().optional(),
  q: id.optional(),
  include_archived: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  starting_after: id.optional(),
  /** Paging backwards is for view lists only. */
  ending_before: id.optional(),
  view: z.string().trim().min(1).optional(),
  filter: z.string().min(1).optional(),
  sort: z.string().trim().min(1).optional(),
})

/** Counts per standard view, or per value of `group` within one view. */
export const initiativeCountsQuerySchema = z.strictObject({
  view: z.string().trim().min(1).optional(),
  filter: z.string().min(1).optional(),
  views: z.string().trim().min(1).optional(),
  group: z.string().trim().min(1).optional(),
  q: id.optional(),
})

export const createInitiativeBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  summary: z.string().trim().max(280).nullable().optional(),
  description: optionalText,
  status: status.optional(),
  priority: priority.optional(),
  updateCadence: z.enum(['off', 'weekly', 'biweekly', 'monthly']).optional(),
  ownerUserId: id.nullable().optional(),
  leadTeamId: id.nullable().optional(),
  startDate: z.number().int().nullable().optional(),
  targetDate: z.number().int().nullable().optional(),
  startDatePrecision: precision.optional(),
  targetDatePrecision: precision.optional(),
  parentInitiativeId: id.nullable().optional(),
  position: z.number().int().optional(),
})

export const updateInitiativeBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    summary: z.string().trim().max(280).nullable().optional(),
    description: optionalText,
    status: status.optional(),
    priority: priority.optional(),
    updateCadence: z.enum(['off', 'weekly', 'biweekly', 'monthly']).optional(),
    ownerUserId: id.nullable().optional(),
    leadTeamId: id.nullable().optional(),
    startDate: z.number().int().nullable().optional(),
    targetDate: z.number().int().nullable().optional(),
    startDatePrecision: precision.optional(),
    targetDatePrecision: precision.optional(),
    position: z.number().int().optional(),
    archived: z.boolean().optional(),
    expectedRevision: z.number().int().min(0).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one field must be provided',
  })

export const reparentInitiativeBodySchema = z.strictObject({
  parentInitiativeId: id.nullable(),
})

export const listChildrenQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  starting_after: id.optional(),
})

export const attachProjectBodySchema = z.strictObject({
  projectId: id,
  position: z.number().int().min(0).optional(),
})

export const reorderProjectsBodySchema = z.strictObject({
  projectIds: z.array(id).min(1).max(500),
})

export const createInitiativeProjectBodySchema = createProjectBodySchema

export const initiativeLabelsBodySchema = z.strictObject({
  labelIds: z.array(id).max(50),
})

export const rollupBatchQuerySchema = z.strictObject({
  ids: z
    .string()
    .trim()
    .min(1)
    .transform((value) => value.split(',').map((entry) => entry.trim()))
    .pipe(z.array(id).min(1).max(50)),
})

export type ListInitiativesQuery = z.infer<typeof listInitiativesQuerySchema>
export type CreateInitiativeBody = z.infer<typeof createInitiativeBodySchema>
export type UpdateInitiativeBody = z.infer<typeof updateInitiativeBodySchema>
export type AttachProjectBody = z.infer<typeof attachProjectBodySchema>
export type CreateInitiativeProjectBody = z.infer<
  typeof createInitiativeProjectBodySchema
>
