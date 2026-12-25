import 'server-only'

import type { ListRows } from '@876/projects/contracts'
import type { ListScope } from '@876/projects/list-views'
import type { ModuleViewsSource } from '@876/projects/views'

import type { FilterQueryInput } from '@/components/patterns/filter-href'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { listAccess } from '@/lib/views/list-access'
import {
  loadResourceViews,
  type ResourceViewsBootstrap,
} from '@/lib/views/load-resource-views'
import { serveViewRows } from '@/lib/views/serve-view-rows'
import { listRowsActor } from '@/lib/views/view-api'
import type { ServedRows } from '@/lib/views/view-list-request'

import { listResource } from './list-resource'
import type { ListPage, ListSetup } from './list-types'

/** Lets in people who may open the list, and says what else they may do. */
const requireListAccess = (resource: keyof ListRows, scope: ListScope) =>
  requireAppAccess(listAccess(resource, scope.project))

/** The views of a list; one without saved views asks for none. */
const viewsOf = (
  resource: keyof ListRows,
  scope: ListScope,
  module?: ModuleViewsSource
): Promise<ResourceViewsBootstrap> =>
  listResource(resource, true, module).capabilities.savedViews
    ? loadResourceViews(resource, scope.project)
    : Promise.resolve({ available: false })

/** What a `ListViewScope` needs: the views and the names of people. */
export async function loadList(
  resource: keyof ListRows,
  scope: ListScope = {},
  module?: ModuleViewsSource
): Promise<ListSetup> {
  const access = await requireListAccess(resource, scope)
  const { orgId } = await requireProjectsContext()
  const [views, members] = await Promise.all([
    viewsOf(resource, scope, module),
    loadMemberLabels(orgId),
  ])
  return {
    resource,
    scope,
    views,
    ...(module ? { module } : {}),
    canEdit: canAccess(access, 'projects.edit'),
    people: members.labels,
    avatars: members.avatars ?? {},
    peopleError: members.error,
  }
}

/** The first page of rows, already being read when the page is sent. */
export async function serveListRows<Key extends keyof ListRows>(
  resource: Key,
  searchParams: FilterQueryInput,
  scope: ListScope = {},
  module?: ModuleViewsSource
): Promise<ServedRows<ListPage<ListRows[Key]>>> {
  const access = await requireListAccess(resource, scope)
  const { orgId, userId } = await requireProjectsContext()
  return serveViewRows<ListPage<ListRows[Key]>>({
    resource: listResource(
      resource,
      canAccess(access, 'projects.edit'),
      module
    ),
    views: () => viewsOf(resource, scope, module),
    searchParams,
    read: async (params) => {
      const page = await projects.listViews.rows(
        orgId,
        resource,
        { ...params, scope },
        await listRowsActor(resource, orgId, userId)
      )
      if (page.error !== null) return { data: null, error: page.error }
      const { data, has_more, totals } = page.data
      return {
        data: { data: data as ListRows[Key][], has_more, totals },
        error: null,
      }
    },
  })
}
