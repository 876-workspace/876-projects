import { AdminRequest } from '../request.js'
import type { AdminRuntime } from '../runtime.js'
import { createdResourceSchema } from '../../schemas.js'
import type { CreatedResource, SubscriptionCreateParams } from '../types.js'

/** `$876.billing.subscriptions.*` — secret-service subscription synchronization. Idempotent create via `externalReference` (core subscription id). */
export function createAdminSubscriptionsResource(runtime: AdminRuntime) {
  return {
    /**
     * Idempotent create: same `externalReference` with compatible payload returns existing subscription.
     * Backing endpoint remains `/ensure` as internal idempotency implementation.
     */
    create(params: SubscriptionCreateParams) {
      return AdminRequest<CreatedResource<'subscription'>>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/admin/subscriptions/ensure',
          body: params,
        },
        createdResourceSchema('subscription')
      )
    },
  }
}
