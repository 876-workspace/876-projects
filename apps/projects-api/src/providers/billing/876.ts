import type { BillingProvider } from './types.js'
import { create876BillingServiceClient } from '@876/billing/service'
import { create876Client } from '@876/billing'
import { serviceCredential } from '../../platform/service-credential.js'
export const billing876: BillingProvider = {
  createClient: () =>
    create876BillingServiceClient({
      baseUrl: process.env.BILLING_API_URL,
      credential: serviceCredential(),
    }),
  createSessionClient: (organizationId, accessToken, requestId) =>
    create876Client({
      baseUrl: process.env.BILLING_API_URL?.trim() || 'http://localhost:4004',
      organizationId,
      accessToken,
      requestId,
    }),
}
