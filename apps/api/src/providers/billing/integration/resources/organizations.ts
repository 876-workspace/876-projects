import { BillingOrganizationSchema } from '../schemas.js'
import { IntegrationRequest } from '../request.js'
import type { IntegrationRuntime } from '../runtime.js'
import type { BillingOrganization } from '../types/index.js'

/** `$876.billing.organizations.*` — Billing workspace integration operations. */
export function createIntegrationOrganizationsResource(
  runtime: IntegrationRuntime
) {
  return {
    /** Retrieves the Billing workspace linked to a core organization. */
    retrieve(organizationId: string) {
      return IntegrationRequest<BillingOrganization>(
        runtime,
        {
          method: 'GET',
          path: `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}`,
        },
        BillingOrganizationSchema
      )
    },
  }
}
