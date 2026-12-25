import 'server-only'

import { HOME_DESTINATION_KEY, homeDestinationSchema } from '@876/projects/preferences'
import { canAccess, canAccessModule, resolveAccessContext } from '@/lib/auth/access-context'
import { issueListPath } from '@/features/projects/issues/issue-links'
import { projects } from '@/lib/clients/projects'
import { listViewActor } from '@/lib/views/view-api'

type Viewer = { orgId: string; userId: string }
type Choice = { value: string; label: string; href: string }
const HOME: Choice = { value: 'home', label: 'Home', href: '/' }
const MY_WORK: Choice = { value: 'my-work', label: 'My Work', href: '/my-work' }
const ISSUES: Choice = { value: 'issues', label: 'Issues', href: '/issues' }

export async function loadHomeDestinations({ orgId, userId }: Viewer) {
  const access = await resolveAccessContext(userId, orgId)
  if (access.status !== 'ok') return [HOME]
  const choices = [HOME]
  if (['projects.view', 'issues.view', 'delivery.view'].some((permission) => canAccess(access.context, permission)))
    choices.push(MY_WORK)
  if (canAccessModule(access.context, 'issues') && canAccess(access.context, 'issues.view')) {
    choices.push(ISSUES)
    const views = await projects.listViews.list(orgId, {
      resource: 'projects.issues',
      ...(await listViewActor(orgId, userId)),
    }).catch(() => null)
    for (const view of views?.data?.data ?? []) {
      const value = `saved:${view.id}`
      if (homeDestinationSchema.safeParse(value).success)
        choices.push({ value, label: view.name, href: `${issueListPath()}?view=${encodeURIComponent(value)}` })
    }
  }
  return choices
}

export function readHomeDestination({ orgId, userId }: Viewer) {
  return projects.preferences.retrieve(orgId, HOME_DESTINATION_KEY, { userId }, {
    signal: AbortSignal.timeout(1500),
  }).catch(() => null)
}

export async function preferredHomeHref(viewer: Viewer): Promise<string> {
  try {
    const result = await readHomeDestination(viewer)
    const preference = homeDestinationSchema.safeParse(result?.data?.value)
    if (!preference.success || preference.data === 'home') return HOME.href
    const choices = await loadHomeDestinations(viewer)
    return choices.find((choice) => choice.value === preference.data)?.href ?? HOME.href
  } catch {
    // A stale saved view or an unavailable preference must not prevent sign-in.
    return HOME.href
  }
}
