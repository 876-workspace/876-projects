'use client'

import { useCallback, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import type { TimeTotals } from '@876/projects/contracts'
import { buildCollectionQuery } from '@876/projects/views'

import type { PhoneListPageResult } from '@/components/ui/phone-list'
import { useResourceViewContext } from '@/design-system/views'
import type { ListViewApi } from '@/lib/client/list-views'

import { isRejectedView } from './use-projects-view-list'
import {
  PHONE_PAGE_LIMIT,
  viewListKey,
  type ServedRows,
} from './view-list-request'

type Page<Row> = { data: Row[]; has_more: boolean; totals?: TimeTotals }

/**
 * The phone's twin of `useProjectsViewList`: the same request, 30 rows at a
 * time after the last row shown. The cursor is the phone list's own state, not
 * the URL. `resetKey` changes when the query does, which starts the list over;
 * `refreshKey` when newer rows may exist, which reads it again in place.
 */
export function useViewPhoneLoader<Row extends { id: string }>(
  api: ListViewApi,
  served?: ServedRows<Page<Row>>
) {
  const view = useResourceViewContext()
  const q = useSearchParams().get('q')?.trim() || undefined
  const params = {
    ...buildCollectionQuery({ ...view, activeGroupBy: null }, q),
    limit: PHONE_PAGE_LIMIT,
  }
  const query = JSON.stringify(params)
  const first = served?.key === viewListKey(params) ? served.rows : null
  const savedView = view.apiView.startsWith('saved:')
  const { markLoaded, setNeedsRepair } = view
  // The server reads the list again with the page, after `router.refresh`.
  const [source, setSource] = useState({ served, version: 0 })
  if (source.served !== served)
    setSource({ served, version: source.version + 1 })

  // Every page of one query has the same totals.
  const [totals, setTotals] = useState<TimeTotals>()

  const load = useCallback(
    async (
      cursor: string | undefined,
      ctx?: { signal: AbortSignal }
    ): Promise<PhoneListPageResult<Row>> => {
      const result =
        !cursor && first
          ? await first
          : await api.list<Page<Row>>(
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
      if (!cursor) setTotals(result.data.totals)
      return {
        data: { data: result.data.data, has_more: result.data.has_more },
        error: null,
      }
    },
    [api, first, query, savedView, markLoaded, setNeedsRepair]
  )

  return {
    load,
    totals,
    resetKey: query,
    refreshKey: `${source.version}:${view.refreshVersion}`,
    filtered: view.isFiltered,
    clearFilters: () => view.setFilter(undefined, { clearQ: true }),
  }
}
