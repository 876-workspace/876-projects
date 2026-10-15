import { z } from 'zod'

import {
  taskStatusSchema,
  runTaskAttemptSchema,
  executionMetadataSchema,
  taskClassSchema,
} from '@876/projects/contracts'

export const taskKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'A task key must be kebab-case.',
  })

const actorField = {
  createdByUserId: z.string().trim().min(1).max(200).nullable().optional(),
  createdByExecutionId: z.string().trim().min(1).max(200).nullable().optional(),
  assignedExecutionId: z.string().trim().min(1).max(200).nullable().optional(),
}

const semanticFields = {
  content: z.string().trim().min(1).max(300).nullable().optional(),
  activeForm: z.string().trim().min(1).max(300).nullable().optional(),
  taskClass: taskClassSchema.nullable().optional(),
}

export const issueTasksParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1).max(200),
  issueRef: z.string().trim().min(1).max(200),
})

export const runTasksParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1).max(200),
  runId: z.string().trim().min(1).max(200),
})

export const taskParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1).max(200),
  taskId: z.string().trim().min(1).max(200),
})

export const taskAttemptsParamsSchema = taskParamsSchema

export const createTaskBodySchema = z.strictObject({
  ...semanticFields,
  key: taskKeySchema.nullable().optional(),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(10000).optional(),
  planPageId: z.string().trim().min(1).max(200).nullable().optional(),
  milestoneKey: taskKeySchema.nullable().optional(),
  parentTaskId: z.string().trim().min(1).max(200).nullable().optional(),
  status: taskStatusSchema.optional(),
  position: z.number().int().min(0).optional(),
  priority: z.string().trim().min(1).max(50).optional(),
  origin: z.enum(['projects', 'harness', 'agent', 'imported']).optional(),
  sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
  blockingReason: z.string().trim().min(1).max(1000).nullable().optional(),
  runId: z.string().trim().min(1).max(200).nullable().optional(),
  ...actorField,
})

export const updateTaskBodySchema = z
  .strictObject({
    ...semanticFields,
    retry: z.boolean().optional(),
    attemptStatus: runTaskAttemptSchema.shape.status.optional(),
    attemptSourceRef: z.string().trim().min(1).max(300).nullable().optional(),
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().max(10000).optional(),
    planPageId: z.string().trim().min(1).max(200).nullable().optional(),
    milestoneKey: taskKeySchema.nullable().optional(),
    parentTaskId: z.string().trim().min(1).max(200).nullable().optional(),
    status: taskStatusSchema.optional(),
    position: z.number().int().min(0).optional(),
    priority: z.string().trim().min(1).max(50).optional(),
    sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
    blockingReason: z.string().trim().min(1).max(1000).nullable().optional(),
    startedAt: z.number().int().nonnegative().nullable().optional(),
    completedAt: z.number().int().nonnegative().nullable().optional(),
    canceledAt: z.number().int().nonnegative().nullable().optional(),
    runId: z.string().trim().min(1).max(200).nullable().optional(),
    assignedExecutionId: actorField.assignedExecutionId,
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one implementation task field must be provided.',
  })
  .refine(
    (body) =>
      Boolean(body.runId) ||
      (body.retry === undefined &&
        body.attemptStatus === undefined &&
        body.attemptSourceRef === undefined),
    {
      message: 'Attempt updates require a runId.',
    }
  )

export const syncTaskInputSchema = z.strictObject({
  ...semanticFields,
  externalTaskId: z.string().trim().min(1).max(300),
  title: z.string().trim().min(1).max(300),
  status: taskStatusSchema.optional(),
  parentExternalTaskId: z.string().trim().min(1).max(300).nullable().optional(),
  position: z.number().int().min(0).optional(),
  metadata: executionMetadataSchema.nullable().optional(),
})

export const syncTasksBodySchema = z.strictObject({
  source: z.strictObject({
    harnessKey: z.string().trim().min(1).max(100),
    sessionId: z.string().trim().min(1).max(200),
    listId: z.string().trim().min(1).max(300).nullable().optional(),
  }),
  tasks: z
    .array(syncTaskInputSchema)
    .max(100)
    .refine(
      (tasks) =>
        tasks.filter((task) => task.status === 'in-progress').length <= 2,
      { message: 'At most two native tasks may be in progress.' }
    ),
  revision: z.number().int().positive().nullable().optional(),
  authoritative: z.boolean().optional(),
})

export const taskSyncStateSchema = z.strictObject({
  organizationId: z.string().trim().min(1).max(200),
  sessionId: z.string().trim().min(1).max(200),
  harnessKey: z.string().trim().min(1).max(100),
  listId: z.string().trim().max(300).nullable(),
})

export type CreateTaskBody = z.infer<typeof createTaskBodySchema>
export type UpdateTaskBody = z.infer<typeof updateTaskBodySchema>
export type SyncTaskInput = z.infer<typeof syncTaskInputSchema>
export type SyncTasksBody = z.infer<typeof syncTasksBodySchema>
