import { BillingReportPreferencesSchema } from '../schemas.js'
import { IntegrationRequest } from '../request.js'
import type { IntegrationRuntime } from '../runtime.js'
import type {
  BillingReportPreferences,
  BillingReportPreferencesUpdateParams,
} from '../types/index.js'

function preferencesPath(organizationId: string): string {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/report-preferences`
}

/** Organization-scoped reporting settings for connected systems. */
export function createIntegrationReportPreferencesResource(
  runtime: IntegrationRuntime
) {
  return {
    retrieve(organizationId: string) {
      return IntegrationRequest<BillingReportPreferences>(
        runtime,
        { method: 'GET', path: preferencesPath(organizationId) },
        BillingReportPreferencesSchema
      )
    },
    update(
      organizationId: string,
      params: BillingReportPreferencesUpdateParams
    ) {
      return IntegrationRequest<BillingReportPreferences>(
        runtime,
        {
          method: 'PATCH',
          path: preferencesPath(organizationId),
          body: params,
        },
        BillingReportPreferencesSchema
      )
    },
  }
}
