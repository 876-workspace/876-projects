export type ModuleRowStatus =
  | { status: 'not-in-plan'; action?: undefined }
  | { status: 'enabled'; action: 'disable' | null }
  | { status: 'disabled'; action: 'enable' }

/**
 * Resolves the Settings → Modules row presentation from the two
 * independent planes. Commercial entitlement gates the row first: an
 * unentitled module never renders an enable control, so toggling
 * organization state can never imply manufactured entitlement.
 */
export function resolveModuleRowStatus(input: {
  optional: boolean
  entitled: boolean
  organizationEnabled: boolean
}): ModuleRowStatus {
  if (!input.entitled) return { status: 'not-in-plan' }
  if (!input.organizationEnabled)
    return { status: 'disabled', action: 'enable' }
  return { status: 'enabled', action: input.optional ? 'disable' : null }
}
