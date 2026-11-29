import { z } from 'zod'
import { planIdParamsSchema } from './plans.schemas.js'

export const PLAN_PHASE_STATUSES = [
  'planned',
  'active',
  'done',
  'canceled',
] as const
export const PHASE_NOTE_KINDS = [
  'progress',
  'checkpoint',
  'blocker',
  'review',
  'clarification',
  'scope-change',
  'continuation',
] as const

export const planPhaseParamsSchema = planIdParamsSchema.extend({
  phaseId: z.string().trim().min(1).max(320),
})

export const planPhaseCreateSchema = z.strictObject({
  title: z.string().trim().min(1).max(300),
  /** Omit to take the next number in the Plan. */
  number: z.number().int().min(1).max(10000).optional(),
  objectiveMarkdown: z.string().max(50000).optional(),
  status: z.enum(PLAN_PHASE_STATUSES).optional(),
  position: z.number().int().min(0).optional(),
  issueIds: z.array(z.string().trim().min(1)).max(100).optional(),
  createdByUserId: z.string().trim().min(1).optional(),
  createdByExecutionId: z.string().trim().min(1).optional(),
})

export const planPhaseUpdateSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(300).optional(),
    objectiveMarkdown: z.string().max(50000).optional(),
    status: z.enum(PLAN_PHASE_STATUSES).optional(),
    position: z.number().int().min(0).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one phase field must be provided.',
  })

export const planPhaseIssuesSchema = z.strictObject({
  issueIds: z.array(z.string().trim().min(1)).max(100),
})

export const phaseNoteCreateSchema = z.strictObject({
  kind: z.enum(PHASE_NOTE_KINDS),
  bodyMarkdown: z.string().trim().min(1).max(50000),
  briefId: z.string().trim().min(1).optional(),
  briefRevisionId: z.string().trim().min(1).optional(),
  briefRevision: z.number().int().positive().optional(),
  issueId: z.string().trim().min(1).optional(),
  authorExecutionId: z.string().trim().min(1).optional(),
  authorUserId: z.string().trim().min(1).optional(),
})

export const phaseNotesQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type PlanPhaseStatus = (typeof PLAN_PHASE_STATUSES)[number]
export type PhaseNoteKind = (typeof PHASE_NOTE_KINDS)[number]
export type PlanPhaseCreateInput = z.infer<typeof planPhaseCreateSchema>
export type PlanPhaseUpdateInput = z.infer<typeof planPhaseUpdateSchema>
export type PhaseNoteCreateInput = z.infer<typeof phaseNoteCreateSchema>
