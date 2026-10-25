import { AdminRequest } from '../request.js'
import type { AdminRuntime } from '../runtime.js'
import { createdResourceSchema } from '../../schemas.js'
import type { CreatedResource, ProductCreateParams } from '../types.js'

/** `$876.billing.products.*` — secret-service product synchronization. Idempotent create via stable `sourceAppId`/`slug` external reference. */
export function createAdminProductsResource(runtime: AdminRuntime) {
  return {
    /**
     * Idempotent create: same `sourceAppId`+`slug` with compatible payload returns existing resource; incompatible identity yields conflict.
     * Backing endpoint remains `/ensure` as internal idempotency implementation.
     */
    create(params: ProductCreateParams) {
      return AdminRequest<CreatedResource<'product'>>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/admin/products/ensure',
          body: params,
        },
        createdResourceSchema('product')
      )
    },
  }
}
