import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { RefundCreatedSchema, RefundListSchema } from '../schemas.js'
import type {
  RefundCreated,
  RefundCreateParams,
  RefundList,
  RequestOptions,
} from '@876/projects/shared/billing/types/index'

/**
 * `$876.billing.refunds.*` — tenant-scoped refund operations.
 *
 * Refunds are immutable once issued: the Billing API serves list and create
 * only (`GET /api/v1/refunds`, `POST /api/v1/refunds`). There is deliberately
 * no `retrieve`, `update`, or `delete`.
 */
export function createRefundsResource(runtime: Runtime) {
  return {
    /** Lists refunds in the active Billing workspace. */
    list(options?: RequestOptions) {
      return Request<RefundList>(
        runtime,
        { method: 'GET', path: '/api/v1/refunds', signal: options?.signal },
        RefundListSchema
      )
    },
    /** Issues a refund against exactly one source: a credit note or a payment. */
    create(params: RefundCreateParams, options?: RequestOptions) {
      return Request<RefundCreated>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/refunds',
          body: params,
          signal: options?.signal,
        },
        RefundCreatedSchema
      )
    },
  }
}
