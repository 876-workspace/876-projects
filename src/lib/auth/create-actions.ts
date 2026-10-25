import type { AccessContext } from '@876/projects/shared/core/access/index'

import { canAccess, canAccessModule } from './access-context.js'

export type CreateAction = { label: string; href: string }

/**
 * Global create destinations and the guards of their pages. The requirements
 * must equal the destination page guards (`/issues/new` requires the issues
 * module and `issues.create`; `/projects/new` requires the projects module
 * and `projects.create`).
 */
const CREATE_ACTION_REQUIREMENTS = [
  {
    label: 'Issue',
    href: '/issues/new',
    module: 'issues',
    permission: 'issues.create',
  },
  {
    label: 'Project',
    href: '/projects/new',
    module: 'projects',
    permission: 'projects.create',
  },
] as const

/**
 * Filters the global create actions to the destinations the subject may use.
 * Resolved on the server from the request-scoped access context; menus and
 * search render the filtered list and never filter client-side.
 */
export function resolveCreateActions(context: AccessContext): CreateAction[] {
  return CREATE_ACTION_REQUIREMENTS.filter(
    (action) =>
      canAccessModule(context, action.module) &&
      canAccess(context, action.permission)
  ).map(({ label, href }) => ({ label, href }))
}
