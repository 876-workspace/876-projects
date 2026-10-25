/** Secret-service client for 876 Billing. */
import 'server-only'

export { create876AdminClient } from './client.js'
export type { AdminClient } from './client.js'
export type {
  AccountingConnectionMode,
  AccountingConnectionStatus,
  AccountingImportResourceType,
  AccountingProvider,
  AccountingProviderAdoptParams,
  AccountingProviderAdoption,
  AccountingProviderAdoptionDeleted,
  AccountingProviderAuthorization,
  AccountingProviderConnection,
  AccountingProviderConnectionCreateParams,
  AccountingProviderConnectionParams,
  AccountingProviderConnectionUpdateParams,
  AccountingProviderEnvironment,
  AccountingProviderImportCandidate,
  AccountingProviderImportListParams,
  AccountingProviderReconcile,
  AccountingProviderReconcileParams,
  AccountingProviderReleaseParams,
  AccountingResourceType,
} from './accounting-providers.js'
export type {
  AdminClientOptions,
  AdminError,
  AdminResult,
  AppBillingStats,
  AppBillingStatsDetail,
  CreatedResource,
  CustomerCreateParams,
  IntervalUnit,
  PlanCreateParams,
  PriceCreateParams,
  PlanBillingStats,
  PlanSubscriberSummary,
  ProductCreateParams,
  SubscriptionCreateParams,
} from './types.js'
export type { SubscriptionStatus } from '@876/projects/shared/billing/types/index'
