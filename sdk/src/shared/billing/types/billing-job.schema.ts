import { z } from 'zod'

import type {
  BillingJob,
  BillingJobAttempt,
  BillingJobList,
  BillingJobWithAttempts,
  BillingReconciliationReport,
} from './billing-job.js'

export const BillingJobSchema = z.object({
  object: z.literal('billing-job'),
  id: z.string(),
  tenantId: z.string(),
  type: z.string(),
  payloadVersion: z.number().int(),
  resourceType: z.string().nullable(),
  resourceId: z.string().nullable(),
  payload: z.unknown(),
  runAt: z.number().int(),
  priority: z.number().int(),
  status: z.string(),
  dedupeKey: z.string(),
  attemptCount: z.number().int(),
  maxAttempts: z.number().int(),
  leaseOwner: z.string().nullable(),
  leaseExpiresAt: z.number().int().nullable(),
  queuedAt: z.number().int().nullable(),
  startedAt: z.number().int().nullable(),
  completedAt: z.number().int().nullable(),
  cancelledAt: z.number().int().nullable(),
  lastErrorCode: z.string().nullable(),
  lastError: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}) satisfies z.ZodType<BillingJob>

export const BillingJobAttemptSchema = z.object({
  object: z.literal('billing-job-attempt'),
  id: z.string(),
  jobId: z.string(),
  attempt: z.number().int(),
  workerId: z.string().nullable(),
  outcome: z.string(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  startedAt: z.number().int(),
  completedAt: z.number().int().nullable(),
  createdAt: z.number().int(),
}) satisfies z.ZodType<BillingJobAttempt>

export const BillingJobWithAttemptsSchema = BillingJobSchema.extend({
  attempts: z.array(BillingJobAttemptSchema),
}) satisfies z.ZodType<BillingJobWithAttempts>

export const BillingJobListSchema = z.object({
  object: z.literal('list'),
  data: z.array(BillingJobSchema),
  hasMore: z.boolean(),
  totalCount: z.number().int().nullable(),
  url: z.string(),
}) satisfies z.ZodType<BillingJobList>

const findingSchema = z.object({
  count: z.number().int(),
  sampleIds: z.array(z.string()),
})

export const BillingReconciliationReportSchema = z.object({
  object: z.literal('billing-reconciliation-report'),
  mode: z.enum(['dry-run', 'apply']),
  checkedAt: z.number().int(),
  dueScheduledSendsWithoutJob: findingSchema,
  expiredLeases: findingSchema,
  latePendingJobs: findingSchema,
  overdueRecurringProfiles: findingSchema,
  overdueSubscriptions: findingSchema,
  finalizedRecurringInvoicesWithoutSchedule: findingSchema,
  staleOutboxEvents: findingSchema,
  repaired: z.object({ sendJobs: z.number().int(), leases: z.number().int() }),
}) satisfies z.ZodType<BillingReconciliationReport>
