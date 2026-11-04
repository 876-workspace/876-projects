import {
  BillingCashSummarySchema,
  BillingCustomerSalesSchema,
  BillingItemSalesSchema,
  BillingReceivablesAgingSchema,
  BillingSalesSummarySchema,
  BillingSubscriptionSummarySchema,
} from '../schemas.js'
import type { ReportQuery } from '@876/projects/shared/reports/query'
import { IntegrationRequest } from '../request.js'
import type { IntegrationRuntime } from '../runtime.js'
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
  BillingCashSummary,
  BillingCashSummaryParams,
  BillingCustomerSales,
  BillingCustomerSalesParams,
  BillingItemSales,
  BillingItemSalesParams,
  BillingReceivablesAging,
  BillingReceivablesAgingParams,
  BillingReportRangeParams,
  BillingSalesSummary,
  BillingSubscriptionSummary,
  BillingSubscriptionSummaryParams,
} from '../types/index.js'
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

function basePath(organizationId: string): string {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/reports`
}

/** Organization-scoped reporting projections for connected systems. */
export function createIntegrationReportsResource(runtime: IntegrationRuntime) {
  return {
    catalog(organizationId: string) {
      return IntegrationRequest(
        runtime,
        { method: 'GET', path: `${basePath(organizationId)}/catalog` },
        ReportCatalogSchema
      )
    },
    run(organizationId: string, key: string, query: ReportQuery) {
      return IntegrationRequest(
        runtime,
        {
          method: 'POST',
          path: `${basePath(organizationId)}/${encodeURIComponent(key)}/run`,
          body: query,
        },
        ReportResultSchema
      )
    },
    salesSummary(organizationId: string, params: BillingReportRangeParams) {
      return IntegrationRequest<BillingSalesSummary>(
        runtime,
        {
          method: 'GET',
          path: `${basePath(organizationId)}/sales-summary`,
          query: {
            from: params.from,
            to: params.to,
            groupBy: params.groupBy,
            customerId: params.customerId,
            itemId: params.itemId,
          },
        },
        BillingSalesSummarySchema
      )
    },
    cashSummary(organizationId: string, params: BillingCashSummaryParams) {
      return IntegrationRequest<BillingCashSummary>(
        runtime,
        {
          method: 'GET',
          path: `${basePath(organizationId)}/cash-summary`,
          query: {
            from: params.from,
            to: params.to,
            groupBy: params.groupBy,
            customerId: params.customerId,
          },
        },
        BillingCashSummarySchema
      )
    },
    receivablesAging(
      organizationId: string,
      params: BillingReceivablesAgingParams = {}
    ) {
      return IntegrationRequest<BillingReceivablesAging>(
        runtime,
        {
          method: 'GET',
          path: `${basePath(organizationId)}/receivables-aging`,
          query: {
            asOf: params.asOf,
            customerId: params.customerId,
            limit: params.limit,
          },
        },
        BillingReceivablesAgingSchema
      )
    },
    itemSales(organizationId: string, params: BillingItemSalesParams) {
      return IntegrationRequest<BillingItemSales>(
        runtime,
        {
          method: 'GET',
          path: `${basePath(organizationId)}/item-sales`,
          query: {
            from: params.from,
            to: params.to,
            itemId: params.itemId,
            limit: params.limit,
          },
        },
        BillingItemSalesSchema
      )
    },
    customerSales(organizationId: string, params: BillingCustomerSalesParams) {
      return IntegrationRequest<BillingCustomerSales>(
        runtime,
        {
          method: 'GET',
          path: `${basePath(organizationId)}/customer-sales`,
          query: {
            from: params.from,
            to: params.to,
            limit: params.limit,
          },
        },
        BillingCustomerSalesSchema
      )
    },
    subscriptionSummary(
      organizationId: string,
      params: BillingSubscriptionSummaryParams
    ) {
      return IntegrationRequest<BillingSubscriptionSummary>(
        runtime,
        {
          method: 'GET',
          path: `${basePath(organizationId)}/subscription-summary`,
          query: {
            from: params.from,
            to: params.to,
            groupBy: params.groupBy,
            customerId: params.customerId,
          },
        },
        BillingSubscriptionSummarySchema
      )
    },

    /** Saved (custom) reports: query specs rerun against live data. */
    savedReports: {
      /** Lists the reports the caller owns plus organization-visible ones. */
      list: (organizationId: string) =>
        IntegrationRequest<SavedReportList>(
          runtime,
          { method: 'GET', path: `${basePath(organizationId)}/saved` },
          SavedReportListSchema
        ),
      /** Saves a report customization under the caller's ownership. */
      create: (organizationId: string, params: SavedReportCreateParams) =>
        IntegrationRequest<SavedReportShape>(
          runtime,
          {
            method: 'POST',
            path: `${basePath(organizationId)}/saved`,
            body: params,
          },
          SavedReportSchema
        ),
      /** Retrieves one saved report the caller may read. */
      retrieve: (organizationId: string, id: string) =>
        IntegrationRequest<SavedReportShape>(
          runtime,
          {
            method: 'GET',
            path: `${basePath(organizationId)}/saved/${encodeURIComponent(id)}`,
          },
          SavedReportSchema
        ),
      /** Updates a saved report the caller owns. */
      update: (
        organizationId: string,
        id: string,
        params: SavedReportUpdateParams
      ) =>
        IntegrationRequest<SavedReportShape>(
          runtime,
          {
            method: 'PATCH',
            path: `${basePath(organizationId)}/saved/${encodeURIComponent(id)}`,
            body: params,
          },
          SavedReportSchema
        ),
      /** Deletes a saved report the caller owns. */
      delete: (organizationId: string, id: string) =>
        IntegrationRequest<SavedReportDeleted>(
          runtime,
          {
            method: 'DELETE',
            path: `${basePath(organizationId)}/saved/${encodeURIComponent(id)}`,
          },
          SavedReportDeletedSchema
        ),
      /** Reruns a readable saved report against live data. */
      run: (organizationId: string, id: string) =>
        IntegrationRequest(
          runtime,
          {
            method: 'POST',
            path: `${basePath(organizationId)}/saved/${encodeURIComponent(id)}/run`,
          },
          ReportResultSchema
        ),
    },
    /** Personal report pins for the caller. */
    reportPins: {
      /** Lists the caller's pins, omitting unavailable targets. */
      list: (organizationId: string) =>
        IntegrationRequest<ReportPinList>(
          runtime,
          { method: 'GET', path: `${basePath(organizationId)}/pins` },
          ReportPinListSchema
        ),
      /** Pins a system report or a readable saved report. */
      create: (organizationId: string, params: ReportPinCreateParams) =>
        IntegrationRequest<ReportPinShape>(
          runtime,
          {
            method: 'POST',
            path: `${basePath(organizationId)}/pins`,
            body: params,
          },
          ReportPinSchema
        ),
      /** Removes a pin. */
      delete: (organizationId: string, params: ReportPinDeleteParams) =>
        IntegrationRequest<ReportPinDeleted>(
          runtime,
          {
            method: 'DELETE',
            path: `${basePath(organizationId)}/pins`,
            body: params,
          },
          ReportPinDeletedSchema
        ),
    },
  }
}
