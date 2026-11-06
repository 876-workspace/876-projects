import { Request } from '../request.js'
import type { ReportQuery } from '@876/projects/shared/reports/query'
import type { Runtime } from '../runtime.js'
import {
  CashSummarySchema,
  CustomerSalesSchema,
  ItemSalesSchema,
  ItemSalesSummarySchema,
  ReceivablesAgingSchema,
  SalesSummarySchema,
  SubscriptionSummarySchema,
} from '../schemas.js'
import type {
  ReportPinCreateParams,
  ReportPinDeleteParams,
  ReportPinDeleted,
  ReportPinList,
  ReportPinShape,
  SavedReportCreateParams,
  SavedReportDeleted,
  SavedReportList,
  SavedReportShape,
  SavedReportUpdateParams,
  CashSummary,
  CashSummaryParams,
  CustomerSales,
  CustomerSalesParams,
  ItemSales,
  ItemSalesParams,
  ItemSalesSummary,
  ItemSalesSummaryParams,
  ReceivablesAging,
  ReceivablesAgingParams,
  ReportRangeParams,
  RequestOptions,
  SalesSummary,
  SubscriptionSummary,
  SubscriptionSummaryParams,
} from '@876/projects/shared/billing/types/index'
import {
  ReportCatalogSchema,
  ReportPinDeletedSchema,
  ReportPinListSchema,
  ReportPinSchema,
  ReportResultSchema,
  SavedReportDeletedSchema,
  SavedReportListSchema,
  SavedReportSchema,
} from '@876/projects/shared/billing/types/report-runtime.schema'

function rangeQuery(
  params: ReportRangeParams
): Record<string, string | number | undefined> {
  return {
    from: params.from,
    to: params.to,
    groupBy: params.groupBy,
    customerId: params.customerId,
    itemId: params.itemId,
  }
}

/** `$876.billing.reports.*` — tenant reporting projections. */
export function createReportsResource(runtime: Runtime) {
  return {
    catalog(options?: RequestOptions) {
      return Request(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/reports/catalog',
          signal: options?.signal,
        },
        ReportCatalogSchema
      )
    },
    run(key: string, query: ReportQuery, options?: RequestOptions) {
      return Request(
        runtime,
        {
          method: 'POST',
          path: `/api/v1/reports/${encodeURIComponent(key)}/run`,
          body: query,
          signal: options?.signal,
        },
        ReportResultSchema
      )
    },
    /** Retrieves gross, credit, and net sales bucketed in the tenant timezone. */
    salesSummary(params: ReportRangeParams, options?: RequestOptions) {
      return Request<SalesSummary>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/reports/sales-summary',
          query: rangeQuery(params),
          signal: options?.signal,
        },
        SalesSummarySchema
      )
    },
    /** Retrieves received cash, refunds, and net cash per bucket. */
    cashSummary(params: CashSummaryParams, options?: RequestOptions) {
      return Request<CashSummary>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/reports/cash-summary',
          query: {
            from: params.from,
            to: params.to,
            groupBy: params.groupBy,
            customerId: params.customerId,
          },
          signal: options?.signal,
        },
        CashSummarySchema
      )
    },
    /** Retrieves receivables aging buckets plus top debtors per currency. */
    receivablesAging(
      params: ReceivablesAgingParams = {},
      options?: RequestOptions
    ) {
      return Request<ReceivablesAging>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/reports/receivables-aging',
          query: {
            asOf: params.asOf,
            customerId: params.customerId,
            limit: params.limit,
          },
          signal: options?.signal,
        },
        ReceivablesAgingSchema
      )
    },
    /** Retrieves the top-N item sales rows per variant and currency. */
    itemSales(params: ItemSalesParams, options?: RequestOptions) {
      return Request<ItemSales>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/reports/item-sales',
          query: {
            from: params.from,
            to: params.to,
            itemId: params.itemId,
            limit: params.limit,
          },
          signal: options?.signal,
        },
        ItemSalesSchema
      )
    },
    /** Retrieves the top-N customers by net sales. */
    customerSales(params: CustomerSalesParams, options?: RequestOptions) {
      return Request<CustomerSales>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/reports/customer-sales',
          query: {
            from: params.from,
            to: params.to,
            limit: params.limit,
          },
          signal: options?.signal,
        },
        CustomerSalesSchema
      )
    },
    /** Retrieves current MRR/ARR, lifecycle buckets, and churn. */
    subscriptionSummary(
      params: SubscriptionSummaryParams,
      options?: RequestOptions
    ) {
      return Request<SubscriptionSummary>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/reports/subscription-summary',
          query: {
            from: params.from,
            to: params.to,
            groupBy: params.groupBy,
            customerId: params.customerId,
          },
          signal: options?.signal,
        },
        SubscriptionSummarySchema
      )
    },

    /** Saved (custom) reports: query specs rerun against live data. */
    savedReports: {
      /** Lists the reports the caller owns plus organization-visible ones. */
      list: (options?: RequestOptions) =>
        Request<SavedReportList>(
          runtime,
          {
            method: 'GET',
            path: '/api/v1/reports/saved',
            signal: options?.signal,
          },
          SavedReportListSchema
        ),
      /** Saves a report customization under the caller's ownership. */
      create: (params: SavedReportCreateParams, options?: RequestOptions) =>
        Request<SavedReportShape>(
          runtime,
          {
            method: 'POST',
            path: '/api/v1/reports/saved',
            body: params,
            signal: options?.signal,
          },
          SavedReportSchema
        ),
      /** Retrieves one saved report the caller may read. */
      retrieve: (id: string, options?: RequestOptions) =>
        Request<SavedReportShape>(
          runtime,
          {
            method: 'GET',
            path: `/api/v1/reports/saved/${encodeURIComponent(id)}`,
            signal: options?.signal,
          },
          SavedReportSchema
        ),
      /** Updates a saved report the caller owns. */
      update: (
        id: string,
        params: SavedReportUpdateParams,
        options?: RequestOptions
      ) =>
        Request<SavedReportShape>(
          runtime,
          {
            method: 'PATCH',
            path: `/api/v1/reports/saved/${encodeURIComponent(id)}`,
            body: params,
            signal: options?.signal,
          },
          SavedReportSchema
        ),
      /** Deletes a saved report the caller owns. */
      delete: (id: string, options?: RequestOptions) =>
        Request<SavedReportDeleted>(
          runtime,
          {
            method: 'DELETE',
            path: `/api/v1/reports/saved/${encodeURIComponent(id)}`,
            signal: options?.signal,
          },
          SavedReportDeletedSchema
        ),
      /** Reruns a readable saved report against live data. */
      run: (id: string, options?: RequestOptions) =>
        Request(
          runtime,
          {
            method: 'POST',
            path: `/api/v1/reports/saved/${encodeURIComponent(id)}/run`,
            signal: options?.signal,
          },
          ReportResultSchema
        ),
    },
    /** Personal report pins for the caller. */
    reportPins: {
      /** Lists the caller's pins, omitting unavailable targets. */
      list: (options?: RequestOptions) =>
        Request<ReportPinList>(
          runtime,
          {
            method: 'GET',
            path: '/api/v1/reports/pins',
            signal: options?.signal,
          },
          ReportPinListSchema
        ),
      /** Pins a system report or a readable saved report. */
      create: (params: ReportPinCreateParams, options?: RequestOptions) =>
        Request<ReportPinShape>(
          runtime,
          {
            method: 'POST',
            path: '/api/v1/reports/pins',
            body: params,
            signal: options?.signal,
          },
          ReportPinSchema
        ),
      /** Removes a pin. */
      delete: (params: ReportPinDeleteParams, options?: RequestOptions) =>
        Request<ReportPinDeleted>(
          runtime,
          {
            method: 'DELETE',
            path: '/api/v1/reports/pins',
            body: params,
            signal: options?.signal,
          },
          ReportPinDeletedSchema
        ),
    },
  }
}
