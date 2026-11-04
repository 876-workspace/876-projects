import { z } from 'zod'
import { executionRoleSchema } from './delivery.schemas.js'

const profile = z.strictObject({
  modelProfile: z.string().trim().min(1).max(100).nullable().optional(),
  effort: z.string().trim().min(1).max(100).nullable().optional(),
})
export const dispatchEnqueueSchema = z.strictObject({
  parentExecutionId: z.string().trim().min(1),
  issueId: z.string().trim().min(1),
  taskId: z.string().trim().min(1),
  briefId: z.string().trim().min(1),
  priority: z.number().int().min(-1000).max(1000).default(0),
  dependsOn: z.array(z.string().trim().min(1)).max(100).default([]),
  spec: z.strictObject({
    harness: z.string().trim().min(1).max(100),
    role: executionRoleSchema.default('implementer'),
    access: z.enum(['standard', 'trusted']).default('standard'),
    worktree: z.string().trim().min(1).max(1000),
    timeoutMs: z.number().int().positive().nullable().optional(),
  }),
  policy: z.array(profile).min(1).max(10).optional(),
})
export const dispatchSupervisorSchema = z.strictObject({
  parentExecutionId: z.string().trim().min(1),
  leaseId: z.string().trim().min(1).optional(),
  leaseSeconds: z.number().int().min(30).max(3600).default(120),
  release: z.boolean().default(false),
})
export const dispatchClaimSchema = z.strictObject({
  parentExecutionId: z.string().trim().min(1),
  supervisorLeaseId: z.string().trim().min(1),
  leaseSeconds: z.number().int().min(30).max(3600).default(120),
})
const revision = z.string().regex(/^[0-9a-f]{40,64}$/)
export const dispatchLeaseSchema = z.strictObject({
  parentExecutionId: z.string().trim().min(1),
  leaseId: z.string().trim().min(1),
  leaseSeconds: z.number().int().min(30).max(3600).default(120),
  executionId: z.string().trim().min(1).optional(),
  briefId: z.string().trim().min(1).optional(),
  workerPid: z.number().int().positive().optional(),
  workerHost: z.string().trim().min(1).max(200).optional(),
  harness: z.string().trim().min(1).max(100).optional(),
  modelIdentifier: z.string().trim().min(1).max(300).optional(),
  baseRevision: revision.optional(),
})
export const dispatchFinishSchema = z.strictObject({
  parentExecutionId: z.string().trim().min(1),
  leaseId: z.string().trim().min(1),
  executionId: z.string().trim().min(1).optional(),
  processResult: z.enum(['exited', 'failed', 'stalled', 'canceled']),
  summary: z.string().max(2000).nullable().optional(),
  resultRevision: revision.optional(),
})
export const dispatchRetrySchema = z.strictObject({
  parentExecutionId: z.string().trim().min(1),
  additionalPolicy: z.array(profile).max(10).default([]),
})
export const dispatchConfigSchema = z
  .strictObject({
    parentExecutionId: z.string().trim().min(1),
    concurrency: z.number().int().min(1).max(32).optional(),
    maxDelegationDepth: z.number().int().min(1).max(4).optional(),
    profiles: z
      .record(
        z.string().trim().min(1).max(100),
        z.string().trim().min(1).max(300)
      )
      .optional(),
    policy: z.array(profile).min(1).max(10).optional(),
  })
  .refine(
    (input) =>
      input.concurrency !== undefined ||
      input.maxDelegationDepth !== undefined ||
      input.profiles !== undefined ||
      input.policy !== undefined,
    { message: 'Provide a Run setting.' }
  )
export type DispatchEnqueue = z.infer<typeof dispatchEnqueueSchema>
export type DispatchClaim = z.infer<typeof dispatchClaimSchema>
export type DispatchLease = z.infer<typeof dispatchLeaseSchema>
export type DispatchFinish = z.infer<typeof dispatchFinishSchema>
