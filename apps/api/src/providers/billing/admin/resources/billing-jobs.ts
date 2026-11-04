import {
  BillingJobListSchema,
  BillingJobSchema,
  BillingJobWithAttemptsSchema,
  BillingReconciliationReportSchema,
} from '@876/projects/shared/billing/types/billing-job.schema'
import type {
  BillingJobListParams,
  BillingReconciliationMode,
} from '@876/projects/shared/billing/types/billing-job'
import { AdminRequest } from '../request.js'
import type { AdminRuntime } from '../runtime.js'

function jobPath(jobId: string, action?: 'retry' | 'cancel' | 'reschedule') {
  const base = `/api/v1/admin/billing/jobs/${encodeURIComponent(jobId)}`
  return action ? `${base}/${action}` : base
}

/** Operator view and control of Billing's scheduled execution jobs. */
export function createAdminBillingJobsResource(runtime: AdminRuntime) {
  return {
    /** Lists jobs across tenants, newest first, optionally by status. */
    list(params: BillingJobListParams = {}) {
      return AdminRequest(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/admin/billing/jobs',
          query: {
            status: params.status,
            startingAfter: params.startingAfter,
            endingBefore: params.endingBefore,
            limit: params.limit,
          },
        },
        BillingJobListSchema
      )
    },

    /** Retrieves one job with its full attempt history. */
    retrieve(jobId: string) {
      return AdminRequest(
        runtime,
        { method: 'GET', path: jobPath(jobId) },
        BillingJobWithAttemptsSchema
      )
    },

    /** Returns a parked or failed job to `pending` for immediate pickup. */
    retry(jobId: string) {
      return AdminRequest(
        runtime,
        { method: 'POST', path: jobPath(jobId, 'retry'), body: {} },
        BillingJobSchema
      )
    },

    /** Cancels a job that has not reached a terminal state. */
    cancel(jobId: string) {
      return AdminRequest(
        runtime,
        { method: 'POST', path: jobPath(jobId, 'cancel'), body: {} },
        BillingJobSchema
      )
    },

    /** Moves a pending job's run time (Unix seconds). */
    reschedule(jobId: string, params: { runAt: number }) {
      return AdminRequest(
        runtime,
        { method: 'POST', path: jobPath(jobId, 'reschedule'), body: params },
        BillingJobSchema
      )
    },

    /** Reports runtime drift; `apply` repairs jobs and leases when enabled. */
    reconcile(params: { mode: BillingReconciliationMode }) {
      return AdminRequest(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/admin/billing/reconcile',
          body: params,
        },
        BillingReconciliationReportSchema
      )
    },
  }
}
