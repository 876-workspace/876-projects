export type BillingJobStatus =
  | 'pending'
  | 'queued'
  | 'processing'
  | 'succeeded'
  | 'skipped'
  | 'cancelled'
  | 'parked'

export type BillingJob = {
  object: 'billing-job'
  id: string
  tenantId: string
  type: string
  payloadVersion: number
  resourceType: string | null
  resourceId: string | null
  payload: unknown
  runAt: number
  priority: number
  status: string
  dedupeKey: string
  attemptCount: number
  maxAttempts: number
  leaseOwner: string | null
  leaseExpiresAt: number | null
  queuedAt: number | null
  startedAt: number | null
  completedAt: number | null
  cancelledAt: number | null
  lastErrorCode: string | null
  lastError: string | null
  createdAt: number
  updatedAt: number
}

export type BillingJobAttempt = {
  object: 'billing-job-attempt'
  id: string
  jobId: string
  attempt: number
  workerId: string | null
  outcome: string
  errorCode: string | null
  errorMessage: string | null
  startedAt: number
  completedAt: number | null
  createdAt: number
}

export type BillingJobWithAttempts = BillingJob & {
  attempts: BillingJobAttempt[]
}

export type BillingJobList = {
  object: 'list'
  data: BillingJob[]
  hasMore: boolean
  totalCount: number | null
  url: string
}

export type BillingJobListParams = {
  status?: BillingJobStatus
  startingAfter?: string
  endingBefore?: string
  limit?: number
}

export type BillingReconciliationMode = 'dry-run' | 'apply'

export type BillingReconciliationFinding = {
  count: number
  sampleIds: string[]
}

export type BillingReconciliationReport = {
  object: 'billing-reconciliation-report'
  mode: BillingReconciliationMode
  checkedAt: number
  dueScheduledSendsWithoutJob: BillingReconciliationFinding
  expiredLeases: BillingReconciliationFinding
  latePendingJobs: BillingReconciliationFinding
  overdueRecurringProfiles: BillingReconciliationFinding
  overdueSubscriptions: BillingReconciliationFinding
  finalizedRecurringInvoicesWithoutSchedule: BillingReconciliationFinding
  staleOutboxEvents: BillingReconciliationFinding
  repaired: { sendJobs: number; leases: number }
}
