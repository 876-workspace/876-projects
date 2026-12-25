import type { DataTableLimit } from '@/components/ui/lib/data-table-limit'
import type { PhoneListPageResult } from '@/components/ui/phone-list'

import type { StateAction } from '../states/list-states'

/** Loads one page of phone rows; `cursor` is the last row's id. */
export type ResourceListLoad<T> = (
  cursor: string | undefined,
  ctx?: { signal: AbortSignal }
) => Promise<PhoneListPageResult<T>>

/** A failed load, as Core reports it. */
export type ListLoadError = { message: string; code?: string }

/** Which state stands in for the rows. */
export type ListStateKind =
  'empty' | 'no-results' | 'error' | 'access' | 'offline'

/**
 * The words a list's states use. Pages pass only these; the list chooses
 * the state from what its loader returned.
 */
export type ResourceListCopy = {
  /** The section, for "You don't have access to Users". */
  section: string
  /** Plural noun for the phone footer, "All 42 users loaded". */
  noun: string
  empty: {
    title: string
    description?: string
    action?: StateAction
    /** When the default view leaves records out; "No <view heading>" if unset. */
    narrowedTitle?: string
  }
  noResults?: { title?: string; description?: string }
  error?: {
    title?: string
    /** Its own words for a cause a person can act on, by error code. */
    causes?: Readonly<Record<string, { title: string; description: string }>>
  }
}

/** What the footer shows, published by the body that is mounted. */
export type ResourceListFooterInfo =
  | {
      mode: 'pager'
      firstId: string | null
      lastId: string | null
      hasMore: boolean
      count: number
      limit: DataTableLimit
    }
  | { mode: 'phone'; loaded: number; hasMore: boolean }
