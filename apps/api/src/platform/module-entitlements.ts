import { providers } from '../providers/index.js'

/** Resolve product module grants from the selected entitlement provider. */
export function resolveModuleEntitlements(
  organizationId: string
): Promise<string[] | null> {
  return providers.entitlements.resolveModules(organizationId)
}
