import 'server-only'

import { cache } from 'react'
import type { ListView, ListViewResourceKey } from '@876/projects/list-views'
import type { ViewPreference } from '@876/projects/preferences'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { readPersonalViews } from '@/lib/personalization/view-preference-store'
import { getNamedViewPreference } from '@/lib/personalization/views'

import { listPreferenceKey } from './list-preference-key'
import { listViewActor, withOwnerNames } from './view-api'

/** What a list page needs to show saved views, loaded on the server. */
export type ResourceViewsBootstrap =
  | {
      available: true
      savedViews: ListView[]
      preference: ViewPreference
    }
  | { available: false }

/**
 * The person's saved views and preferences for one list. When either cannot
 * be read the list still works on its standard views. A layout and its page
 * share one read.
 */
export const loadResourceViews = cache(async function loadResourceViews(
  resource: ListViewResourceKey,
  /** Adds the project's own views to the workspace's. */
  projectId?: string
): Promise<ResourceViewsBootstrap> {
  const { orgId, userId } = await requireProjectsContext()
  const [views, stored] = await Promise.all([
    listViewActor(orgId, userId).then((actor) =>
      projects.listViews.list(orgId, { resource, projectId, ...actor })
    ),
    readPersonalViews(orgId, userId).catch(() => null),
  ])
  if (views.error || !stored?.data) return { available: false }
  return {
    available: true,
    savedViews: await withOwnerNames(orgId, views.data.data),
    preference: getNamedViewPreference(
      stored.data.views,
      listPreferenceKey(resource, projectId)
    ),
  }
})
