import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  ChartAccountDeletedSchema,
  ChartAccountListSchema,
  ChartAccountSchema,
} from '../schemas.js'
import type {
  ChartAccount,
  ChartAccountCreateParams,
  ChartAccountDeleted,
  ChartAccountList,
  ChartAccountListParams,
  ChartAccountUpdateParams,
  RequestOptions,
} from '@876/projects/shared/billing/types/index'

/** `billing.chartAccounts.*` — tenant-scoped chart-of-accounts operations. */
export function createChartAccountsResource(runtime: Runtime) {
  return {
    /** Lists chart accounts in the active Billing workspace. */
    list(params: ChartAccountListParams = {}, options?: RequestOptions) {
      return Request<ChartAccountList>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/accounting/accounts',
          query: {
            classification: params.classification,
            type: params.type,
            detailType: params.detailType,
            status: params.status,
            parentId: params.parentId,
            postingPolicy: params.postingPolicy,
            isSystemAccount: params.isSystemAccount,
            currency: params.currency,
            exposeToInvoiceExpenses: params.exposeToInvoiceExpenses,
            q: params.q,
            starting_after: params.startingAfter,
            ending_before: params.endingBefore,
            limit: params.limit,
          },
          signal: options?.signal,
        },
        ChartAccountListSchema
      )
    },
    /** Retrieves a single chart account by ID. */
    retrieve(chartAccountId: string, options?: RequestOptions) {
      return Request<ChartAccount>(
        runtime,
        {
          method: 'GET',
          path: `/api/v1/accounting/accounts/${encodeURIComponent(chartAccountId)}`,
          signal: options?.signal,
        },
        ChartAccountSchema
      )
    },
    /** Creates a chart account in the active Billing workspace. */
    create(params: ChartAccountCreateParams, options?: RequestOptions) {
      return Request<ChartAccount>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/accounting/accounts',
          body: params,
          signal: options?.signal,
        },
        ChartAccountSchema
      )
    },
    /** Updates a chart account. Pass back the version from the last read. */
    update(
      chartAccountId: string,
      params: ChartAccountUpdateParams,
      options?: RequestOptions
    ) {
      return Request<ChartAccount>(
        runtime,
        {
          method: 'PATCH',
          path: `/api/v1/accounting/accounts/${encodeURIComponent(chartAccountId)}`,
          body: params,
          signal: options?.signal,
        },
        ChartAccountSchema
      )
    },
    /** Deletes a chart account by ID. */
    delete(chartAccountId: string, options?: RequestOptions) {
      return Request<ChartAccountDeleted>(
        runtime,
        {
          method: 'DELETE',
          path: `/api/v1/accounting/accounts/${encodeURIComponent(chartAccountId)}`,
          signal: options?.signal,
        },
        ChartAccountDeletedSchema
      )
    },
  }
}
