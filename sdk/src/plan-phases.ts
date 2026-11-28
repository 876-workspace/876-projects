import { z } from 'zod'
import { createListSchema } from './list-schema.js'

export const PLAN_PHASE_STATUSES = [
  'planned',
  'active',
  'done',
  'canceled',
] as const
export const planPhaseStatusSchema = z.enum(PLAN_PHASE_STATUSES)
export type PlanPhaseStatus = z.infer<typeof planPhaseStatusSchema>

export const PHASE_NOTE_KINDS = [
  'progress',
  'checkpoint',
  'blocker',
  'review',
  'clarification',
  'scope-change',
  'continuation',
] as const
export const phaseNoteKindSchema = z.enum(PHASE_NOTE_KINDS)
export type PhaseNoteKind = z.infer<typeof phaseNoteKindSchema>

export const planPhaseProgressSchema = z.object({
  briefs: z.number().int(),
  completed: z.number().int(),
  failed: z.number().int(),
  open: z.number().int(),
})
export type PlanPhaseProgress = z.infer<typeof planPhaseProgressSchema>

/** Persistent, plan-owned implementation phase. Displayed as "Phase {number}". */
export const planPhaseSchema = z.object({
  object: z.literal('projects.plan-phase'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  planId: z.string(),
  number: z.number().int(),
  name: z.string(),
  title: z.string(),
  objectiveMarkdown: z.string(),
  status: planPhaseStatusSchema,
  position: z.number().int(),
  issueIds: z.array(z.string()),
  progress: planPhaseProgressSchema.optional(),
  createdByUserId: z.string().nullable(),
  createdByExecutionId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PlanPhase = z.infer<typeof planPhaseSchema>
export const planPhaseListSchema = createListSchema(planPhaseSchema)

/** Append-only handoff context between agents; not a checklist. */
export const phaseNoteSchema = z.object({
  object: z.literal('projects.phase-note'),
  id: z.string(),
  tenantId: z.string(),
  /** A note belongs to a phase, a Brief, or both. */
  phaseId: z.string().nullable(),
  briefId: z.string().nullable(),
  /** The Brief revision ID and number this note was written against. */
  briefRevisionId: z.string().nullable().optional(),
  briefRevision: z.number().int().positive().nullable().optional(),
  kind: phaseNoteKindSchema,
  bodyMarkdown: z.string(),
  issueId: z.string().nullable(),
  authorExecutionId: z.string().nullable(),
  authorUserId: z.string().nullable(),
  resolvedAt: z.number().nullable().optional(),
  sourceRef: z.string().nullable().optional(),
  createdAt: z.number(),
})
export type PhaseNote = z.infer<typeof phaseNoteSchema>
export const phaseNoteListSchema = createListSchema(phaseNoteSchema)

export type CreatePlanPhaseInput = {
  title: string
  /** Omit to take the next number in the Plan. */
  number?: number
  objectiveMarkdown?: string
  status?: PlanPhaseStatus
  position?: number
  issueIds?: string[]
  createdByUserId?: string
  createdByExecutionId?: string
}
export type UpdatePlanPhaseInput = {
  title?: string
  objectiveMarkdown?: string
  status?: PlanPhaseStatus
  position?: number
}
export type CreatePhaseNoteInput = {
  kind: PhaseNoteKind
  bodyMarkdown: string
  briefId?: string
  briefRevisionId?: string
  briefRevision?: number
  issueId?: string
  authorExecutionId?: string
  authorUserId?: string
}
