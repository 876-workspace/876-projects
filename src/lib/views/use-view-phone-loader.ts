'use client'

import { useCallback } from 'react'
import { buildCollectionQuery } from '@876/projects/views'

import type { PhoneListPageResult } from '@/components/ui/phone-list'
import { useResourceViewContext } from '@/design-system/views'
import type { ListViewApi } from '@/lib/client/list-views'

import { isRejectedView, useCollectionParams } from './use-projects-view-list'

/** Rows per page on a phone. */
export const PHONE_PAGE_LIMIT = 30

/**
 * The phone's twin of `useProjectsViewList`: the same request, 30 rows at a
 * time after the last row shown. The cursor is the phone list's own state, not
 * the URL; `resetKey` changes when the query does, which starts the list over.
 */
export function useViewPhoneLoader<Row extends { id: string }>(
  api: ListViewApi
) {
  const view = useResourceViewContext()
  const q = useCollectionParams().get('q')?.trim() || undefined
  const query = JSON.stringify({
    ...buildCollectionQuery(view, q),
    limit: PHONE_PAGE_LIMIT,
  })
  const savedView = view.apiView.startsWith('saved:')
  const { markLoaded, setNeedsRepair } = view

  const load = useCallback(
    async (
      cursor: string | undefined,
      ctx?: { signal: AbortSignal }
    ): Promise<PhoneListPageResult<Row>> => {
      const result = await api.list<{ data: Row[]; has_more: boolean }>(
        {
          ...JSON.parse(query),
          ...(cursor ? { startingAfter: cursor } : {}),
        },
        { signal: ctx?.signal }
      )
      if (result.error) {
        const { message, code } = result.error
        if (savedView && isRejectedView(code)) setNeedsRepair(true)
        return { data: null, error: { message, code } }
      }
      markLoaded()
      return {
        data: { data: result.data.data, has_more: result.data.has_more },
        error: null,
      }
    },
    [api, query, savedView, markLoaded, setNeedsRepair]
  )

  return {
    load,
    resetKey: JSON.stringify([query, view.refreshVersion]),
    filtered: view.isFiltered,
    clearFilters: () => view.setFilter(undefined, { clearQ: true }),
  }
}
