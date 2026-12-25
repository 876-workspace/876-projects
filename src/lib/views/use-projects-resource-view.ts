'use client'

import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'
import type { ListViewResourceKey } from '@876/projects/list-views'
import { EMPTY_VIEW_PREFERENCE } from '@876/projects/preferences'
import type {
  ResourceViewField,
  ResourceViewsDefinition,
} from '@876/projects/views'

import {
  useResourceView,
  type RelationOptionsParams,
  type ResourceViewController,
  type UseResourceViewOptions,
} from '@/components/ui/views/use-resource-view'
import { createSavedViewsApi, type ListViewApi } from '@/lib/client/list-views'
import { updateViewPreference } from '@/lib/client/view-preferences'

import type { ResourceViewsBootstrap } from './load-resource-views'
import { listPreferenceKey } from './list-preference-key'
import { withPins } from './saved-view-hooks'

const NO_PREFERENCE = withPins(EMPTY_VIEW_PREFERENCE)

/**
 * One Projects list on views: the saved views and preferences the page loaded,
 * the server's counts, fields and options, and toasts for failures.
 */
export function useProjectsResourceView({
  resource,
  basePath,
  bootstrap,
  api,
  projectId,
}: {
  resource: ResourceViewsDefinition
  basePath: string
  bootstrap: ResourceViewsBootstrap
  api: ListViewApi
  /** Set on a project's own list: its views join the workspace's. */
  projectId?: string
}): ResourceViewController {
  const resourceKey = resource.resource as ListViewResourceKey
  const available = bootstrap.available
  const initialPreference = useMemo(
    () =>
      bootstrap.available ? withPins(bootstrap.preference) : NO_PREFERENCE,
    [bootstrap]
  )
  const initialSavedViews = useMemo(
    () => (bootstrap.available ? bootstrap.savedViews : []),
    [bootstrap]
  )
  const savedViewsApi = useMemo(
    () => createSavedViewsApi(projectId),
    [projectId]
  )

  const loadFields = useCallback(async () => {
    const result = await api.fields()
    // The server checked these against the same field types the hook reads.
    return result.error ? null : (result.data.data as ResourceViewField[])
  }, [api])

  const loadSystemCounts = useCallback(
    async (views: string[]) => {
      const result = await api.counts({ views })
      if (result.error || result.data.object !== 'view_counts') return null
      return Object.fromEntries(
        result.data.data.map((item) => [item.view, item.count])
      )
    },
    [api]
  )

  const loadCurrentCount = useCallback<
    NonNullable<UseResourceViewOptions['loadCurrentCount']>
  >(
    async (params) => {
      const result = await api.counts({ ...params, views: [params.view] })
      if (result.error || result.data.object !== 'view_counts') return null
      return result.data.data[0]?.count ?? null
    },
    [api]
  )

  const loadGroupCounts = useCallback<
    NonNullable<UseResourceViewOptions['loadGroupCounts']>
  >(
    async ({ groupBy, ...params }) => {
      const result = await api.counts({ ...params, group: groupBy })
      if (result.error || result.data.object !== 'group_counts') return null
      return result.data.data
    },
    [api]
  )

  const loadFieldOptions = useCallback(
    async ({ field, ...search }: RelationOptionsParams) => {
      const record = resource.fieldsById[field]?.record
      if (!record) return null
      const result = await api.options({ record, ...search })
      return result.error ? null : result.data
    },
    [api, resource]
  )

  const onNotify = useCallback(
    (message: string, variant?: 'info' | 'error') => {
      if (variant === 'error') toast.error(message)
      else toast(message)
    },
    []
  )

  return useResourceView({
    resource,
    resourceKey,
    preferenceKey: listPreferenceKey(resourceKey, projectId),
    projectId,
    basePath,
    initialPreference,
    savePreference: updateViewPreference,
    preferencesAvailable: available,
    initialSavedViews,
    savedViewsApi,
    loadFields,
    loadSystemCounts,
    loadCurrentCount,
    loadGroupCounts,
    loadFieldOptions,
    onNotify,
  })
}
