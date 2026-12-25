import 'server-only'

import type { ListViewResourceKey } from '@876/projects/list-views'
import {
  parseViewRef,
  resolveSystemView,
  type ResourceViewsDefinition,
  type ViewLayout,
} from '@876/projects/views'

import {
  toSearchParams,
  type FilterQueryInput,
} from '@/components/patterns/filter-href'
import { resolveDataTableLimit } from '@/components/ui/lib/data-table-limit'
import { resolveInitialEnvironment } from '@/design-system/adaptive/environment/resolve-initial-environment'
import type { ViewListParams } from '@/lib/client/list-views'
import type { ClientResult } from '@/types/client'

import type { ResourceViewsBootstrap } from './load-resource-views'
import { readViewListParams } from './view-api'
import {
  BOARD_PAGE_LIMIT,
  PHONE_PAGE_LIMIT,
  viewListKey,
  type ServedRows,
} from './view-list-request'

/** The view and layout a list opens with, as its own controller resolves them. */
function openingState(
  resource: ResourceViewsDefinition,
  search: URLSearchParams,
  views: ResourceViewsBootstrap
): { view: string; layout: ViewLayout | undefined } {
  const fallback = `system:${resource.defaultView}`
  const saved = (ref: string) => {
    const parsed = parseViewRef(ref)
    return views.available && parsed?.kind === 'saved'
      ? views.savedViews.find((view) => view.id === parsed.id)
      : undefined
  }
  const known = (ref: string) => {
    const parsed = parseViewRef(ref)
    return parsed?.kind === 'system'
      ? Boolean(resolveSystemView(resource, parsed.id))
      : Boolean(saved(ref))
  }
  const preferred = views.available ? views.preference.defaultViewRef : null
  const view =
    search.get('view') ?? (preferred && known(preferred) ? preferred : fallback)
  return { view, layout: saved(view)?.definition.display?.layout }
}

/**
 * Starts reading the first page of a list on views while its page renders, so
 * the first paint has rows. The page does not wait for them: the list does.
 * What only the browser can answer is left to it.
 */
export async function serveViewRows<T>({
  resource,
  views,
  searchParams,
  read,
}: {
  resource: ResourceViewsDefinition
  /** Asked for only when the address does not say what to open. */
  views: () => Promise<ResourceViewsBootstrap>
  searchParams: FilterQueryInput
  read: (params: ViewListParams) => Promise<ClientResult<T>>
}): Promise<ServedRows<T>> {
  const unread = { key: null, rows: null } as const
  const search = toSearchParams(searchParams)
  // A long filter waits in the browser's own storage.
  if (search.has('ctx')) return unread
  let layout = resource.layouts.find((item) => item === search.get('layout'))
  const view = search.get('view')
  // Only a saved view keeps a layout of its own.
  const ownLayout = view?.startsWith('saved:') && !layout
  if (!view || (ownLayout && resource.layouts.length > 1)) {
    const opening = openingState(resource, search, await views())
    search.set('view', opening.view)
    layout ??= opening.layout
  }
  const parsed = readViewListParams(
    search,
    resource.resource as ListViewResourceKey
  )
  if (parsed.error !== undefined) return unread

  const { startingAfter, endingBefore, ...query } = parsed
  const { size } = await resolveInitialEnvironment()
  const params: ViewListParams =
    (layout ?? resource.layouts[0]) === 'board'
      ? { ...query, limit: BOARD_PAGE_LIMIT }
      : size === 'compact'
        ? { ...query, limit: PHONE_PAGE_LIMIT }
        : {
            ...query,
            startingAfter,
            endingBefore,
            limit: resolveDataTableLimit(search.get('limit') ?? undefined),
          }
  return { key: viewListKey(params), rows: read(params).catch(failed) }
}

const failed = () => ({
  data: null,
  error: {
    code: 'request/failed',
    message: 'The list could not be loaded.',
  },
})
