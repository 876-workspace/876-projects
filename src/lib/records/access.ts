import 'server-only'

import {
  canAccess,
  canAccessModule,
  resolveAccessContext,
} from '@/lib/auth/access-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'

/**
 * Who may see a record's header. A layout draws it only for them and leaves
 * turning anyone else away to the page, which knows where to send them.
 */
export async function recordViewer({
  module,
  permission,
}: {
  /** Left out for a record any module's users may open. */
  module?: string
  permission: string
}) {
  const { orgId, userId } = await requireProjectsContext()
  const result = await resolveAccessContext(userId, orgId)
  if (result.status !== 'ok') return null
  const access = result.context
  if (module && !canAccessModule(access, module)) return null
  if (!canAccess(access, permission)) return null
  return { orgId, userId, access }
}
