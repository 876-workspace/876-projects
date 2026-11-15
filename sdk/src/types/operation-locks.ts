import { z } from 'zod'

export const acquireOperationLockSchema = z.object({
  scope: z.string().trim().min(1).max(200),
  holderExecutionId: z.string().min(1).max(200),
  machineId: z.string().trim().min(1).max(200),
  ttlSeconds: z.number().int().min(30).max(3600).default(90),
}).strict()
export const operationLockLeaseSchema = acquireOperationLockSchema.extend({
  fencingToken: z.string().regex(/^[1-9]\d{0,18}$/).refine((value) => {
    try { return BigInt(value) <= 9223372036854775807n }
    catch { return false }
  }),
})
export const operationLockSchema = z.object({
  object: z.literal('operation-lock'),
  scope: z.string(),
  holderExecutionId: z.string(),
  machineId: z.string(),
  fencingToken: z.string(),
  expiresAt: z.number(),
})
export type AcquireOperationLock = z.infer<typeof acquireOperationLockSchema>
export type OperationLockLease = z.infer<typeof operationLockLeaseSchema>
export type OperationLock = z.infer<typeof operationLockSchema>
