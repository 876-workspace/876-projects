import { z } from 'zod'
import { externalWorkerHarnessSchema } from './external-execution.js'
import { createListSchema } from './list-schema.js'

export const WORK_HANDOFF_STATUSES = ['open', 'closed'] as const
export const workHandoffStatusSchema = z.enum(WORK_HANDOFF_STATUSES)
export type WorkHandoffStatus = z.infer<typeof workHandoffStatusSchema>

export const WORK_HANDOFF_CLOSE_REASONS = [
  'finished',
  'closed',
  'expired',
] as const
export const workHandoffCloseReasonSchema = z.enum(WORK_HANDOFF_CLOSE_REASONS)
export type WorkHandoffCloseReason = z.infer<
  typeof workHandoffCloseReasonSchema
>

export const WORK_HANDOFF_ITEM_STATUSES = [
  'waiting',
  'working',
  'blocked',
  'finished',
  'released',
] as const
export const workHandoffItemStatusSchema = z.enum(WORK_HANDOFF_ITEM_STATUSES)
export type WorkHandoffItemStatus = z.infer<typeof workHandoffItemStatusSchema>

const expiresInDaysSchema = z
  .number()
  .int()
  .min(1)
  .max(30)
  .default(7)
  .describe('Days until the key stops working, 1 to 30.')

export const createWorkHandoffSchema = z.strictObject({
  briefIds: z
    .array(z.string().trim().min(1).max(200))
    .min(1)
    .max(30)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'List each Brief once.',
    })
    .describe('Briefs in the order the agent should do them.'),
  harness: externalWorkerHarnessSchema.describe(
    'Cloud agent that takes the work.'
  ),
  // TODO(guidance): say which agents may leave the model out.
  model: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .optional()
    .describe('Model name the cloud agent runs.'),
  title: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Name of the handoff; omit to use the title of the plan.'),
  withKey: z
    .boolean()
    .default(true)
    .describe('False for an agent that cannot reach the Projects API.'),
  expiresInDays: expiresInDaysSchema,
  createdByExecutionId: z.string().trim().min(1).max(200).optional(),
})
export type CreateWorkHandoffInput = z.input<typeof createWorkHandoffSchema>
export type CreateWorkHandoffBody = z.output<typeof createWorkHandoffSchema>

export const replaceWorkHandoffKeySchema = z.strictObject({
  expiresInDays: expiresInDaysSchema,
})
export type ReplaceWorkHandoffKeyInput = z.input<
  typeof replaceWorkHandoffKeySchema
>
export type ReplaceWorkHandoffKeyBody = z.output<
  typeof replaceWorkHandoffKeySchema
>

export const WORK_HANDOFF_LIST_MAX = 100
export type ListWorkHandoffsQuery = {
  state?: WorkHandoffStatus | 'all'
  projectId?: string
  /** Unix seconds: leaves out handoffs that closed before this. */
  closedAfter?: number
  limit?: number
}

export const workHandoffItemSchema = z.strictObject({
  position: z.number().int().positive(),
  briefId: z.string(),
  briefKey: z.string(),
  title: z.string(),
  /** The first of `issueKeys`. */
  issueKey: z.string().nullable(),
  /** The Issues of the Brief's phase now, else the Issue of its Run. */
  issueKeys: z.array(z.string()),
  status: workHandoffItemStatusSchema,
  executionId: z.string().nullable(),
  message: z.string().nullable(),
  messageAt: z.number().int().nullable(),
  startedAt: z.number().int().nullable(),
  finishedAt: z.number().int().nullable(),
  pullRequestUrl: z.string().nullable(),
  /** The agent reported this finish and the work has not shipped. */
  awaitingReview: z.boolean(),
})
export type WorkHandoffItem = z.infer<typeof workHandoffItemSchema>

export const workHandoffSchema = z.strictObject({
  object: z.literal('projects.work-handoff'),
  id: z.string(),
  projectId: z.string(),
  projectKey: z.string(),
  planId: z.string().nullable(),
  title: z.string(),
  harness: externalWorkerHarnessSchema,
  harnessName: z.string(),
  /** Null for a cloud agent whose model nobody said. */
  model: z.string().nullable(),
  status: workHandoffStatusSchema,
  closeReason: workHandoffCloseReasonSchema.nullable(),
  /** What identifies the key; the key itself is only in the create and replace answers. */
  key: z
    .strictObject({
      lastFour: z.string(),
      expiresAt: z.number().int(),
      state: z.enum(['active', 'expired', 'revoked']),
    })
    .nullable(),
  createdByUserId: z.string().nullable(),
  createdByExecutionId: z.string().nullable(),
  lastContactAt: z.number().int().nullable(),
  createdAt: z.number().int(),
  closedAt: z.number().int().nullable(),
  items: z.array(workHandoffItemSchema),
})
export type WorkHandoff = z.infer<typeof workHandoffSchema>

export const workHandoffListSchema = createListSchema(workHandoffSchema)
export type WorkHandoffList = z.infer<typeof workHandoffListSchema>

/** The only answer that holds a full key. It is shown once and cannot be read again. */
export const issuedWorkHandoffSchema = z.strictObject({
  handoff: workHandoffSchema,
  key: z.string().nullable(),
})
export type IssuedWorkHandoff = z.infer<typeof issuedWorkHandoffSchema>
