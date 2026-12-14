import 'server-only'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { readPersonalViews } from './view-preference-store'
import { getNamedViewPreference } from './views'

export async function resolveListView(
  resource: string,
  explicit: string | undefined,
  views: readonly { value: string }[],
  defaultValue: string
) {
  const { orgId, userId } = await requireProjectsContext()
  // A preference outage must not take down the list itself.
  const stored = await readPersonalViews(orgId, userId).catch(() => null)
  const preference = getNamedViewPreference(stored?.data?.views, resource)
  const ref = preference.defaultViewRef
  const preferred = ref?.startsWith('system:')
    ? ref.slice('system:'.length)
    : undefined
  const candidate = explicit ?? preferred
  return {
    value:
      views.find((view) => view.value === candidate)?.value ?? defaultValue,
    preference,
  }
}
