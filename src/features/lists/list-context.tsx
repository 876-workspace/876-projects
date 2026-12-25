'use client'

import { createContext, use, useMemo, type ReactNode } from 'react'

import { ResourceViewProvider } from '@/design-system/views'
import { createListViewApi, type ListViewApi } from '@/lib/client/list-views'
import { useProjectsResourceView } from '@/lib/views/use-projects-resource-view'

import { listResource } from './list-resource'
import type { ListSetup } from './list-types'

type ListContextValue = Pick<
  ListSetup,
  'people' | 'avatars' | 'peopleError'
> & {
  api: ListViewApi
  savedViewsAvailable: boolean
  /** The record the list is kept inside. */
  scope: ListSetup['scope']
}

const ListContext = createContext<ListContextValue | null>(null)

export function useListContext(): ListContextValue {
  const value = use(ListContext)
  if (!value) throw new Error('A planning list needs a ListViewScope.')
  return value
}

/**
 * One planning list on views, with its rows page and its Manage views page
 * inside. When `scope` names a record, no view or filter can leave it.
 */
export function ListViewScope({
  basePath,
  resource,
  scope,
  module,
  views,
  canEdit,
  people,
  avatars,
  peopleError,
  children,
}: ListSetup & { basePath: string; children: ReactNode }) {
  const { project, team, endpoint, rule } = scope
  // Kept while the page is rendered again, so its counts and fields are not
  // asked for each time.
  const api = useMemo(
    () =>
      createListViewApi(resource, {
        ...(project ? { project } : {}),
        ...(team ? { team } : {}),
        ...(endpoint ? { endpoint } : {}),
        ...(rule ? { rule } : {}),
      }),
    [resource, project, team, endpoint, rule]
  )
  const value = useMemo<ListContextValue>(
    () => ({
      api,
      people,
      avatars,
      peopleError,
      savedViewsAvailable: views.available,
      scope,
    }),
    [api, people, avatars, peopleError, views.available, scope]
  )
  const definition = useMemo(
    () => listResource(resource, canEdit, module),
    [resource, canEdit, module]
  )
  const view = useProjectsResourceView({
    resource: definition,
    basePath,
    bootstrap: views,
    api,
    projectId: project,
  })
  return (
    <ListContext value={value}>
      <ResourceViewProvider view={view}>{children}</ResourceViewProvider>
    </ListContext>
  )
}
