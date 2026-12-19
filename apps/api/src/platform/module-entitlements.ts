import { memoizeRequest } from './request-memo.js'
import { providers } from '../providers/index.js'

/** Resolve product module grants from the selected entitlement provider. */
export function resolveModuleEntitlements(
  organizationId: string
): Promise<string[] | null> {
  return memoizeRequest(`entitlements:${organizationId}`, () =>
    providers.entitlements.resolveModules(organizationId)
  )
}
