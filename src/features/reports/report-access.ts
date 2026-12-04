import type { AccessContext } from '@876/projects/shared/core/access/index'
import type { ReportDefinition } from '@876/projects/reports'

import { canAccess, canAccessModule } from '@/lib/auth/access-context'

/**
 * Why the caller may not run a report, or `null` when they may. The service
 * call uses the app's credential, so the web adapter must check this itself.
 */
export function reportUnavailableReason(
  access: AccessContext,
  requirement: Pick<ReportDefinition, 'permission' | 'requires'>
): string | null {
  const off = requirement.requires.modules.filter(
    (module) => !canAccessModule(access, module)
  )
  if (off.length > 0)
    return `This report needs a module that is turned off for this organization: ${off.join(', ')}.`
  if (!canAccess(access, requirement.permission))
    return `You don't have the ${requirement.permission} permission this report needs.`
  return null
}
