import { z } from 'zod'
import { platformRequest } from '../request.js'
import type { PlatformRuntime } from '../runtime.js'

/** Core computes these from the shared billing plane. Flags do not manufacture grants. */
export const appResourceEntitlementsSchema = z.object({
  object: z.literal('app_resource_entitlements'),
  organization_id: z.string().min(1),
  app_slug: z.string().min(1),
  // null means unlimited; a missing key means unavailable, never unlimited.
  entitlements: z.record(
    z.string(),
    z.union([z.boolean(), z.number().int().nonnegative(), z.null()])
  ),
})
export type AppResourceEntitlements = z.infer<
  typeof appResourceEntitlementsSchema
>

export function createAppResourceEntitlementsResource(
  runtime: PlatformRuntime
) {
  return {
    retrieve(params: { organizationId: string; appSlug: string }) {
      return platformRequest<AppResourceEntitlements>(runtime, {
        method: 'GET',
        path: `/organizations/${encodeURIComponent(params.organizationId)}/apps/by-slug/${encodeURIComponent(params.appSlug)}/resource-entitlements`,
      })
    },
  }
}
