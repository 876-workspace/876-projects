import { encodeResourceViewQuery } from '@876/projects/list-views'

import type { ViewListParams } from '@/lib/client/list-views'
import type { ClientResult } from '@/types/client'

/** Rows per page on a phone. */
export const PHONE_PAGE_LIMIT = 30

/** Cards a board loads at once; it has no pager. */
export const BOARD_PAGE_LIMIT = 100

/**
 * The first page of a list, read while the server renders its page. Each
 * render of the page makes a new one, so a list knows that newer rows may
 * exist even when only the browser can read them (`key` is null).
 */
export type ServedRows<T> =
  | {
      /** `viewListKey` of the request these rows answer. */
      key: string
      rows: Promise<ClientResult<T>>
    }
  | { key: null; rows: null }

/** Names one page request, so the server and the browser can compare theirs. */
export function viewListKey(params: ViewListParams): string {
  return JSON.stringify([
    encodeResourceViewQuery(params),
    params.q,
    params.limit,
    params.startingAfter,
    params.endingBefore,
  ])
}
