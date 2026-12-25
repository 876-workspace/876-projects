'use client'

import { useCallback, useMemo, useState, type ReactNode } from 'react'

import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import type { ListViewApi } from '@/lib/client/list-views'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'

import type { ListPage } from './list-types'

const everyHalfMinute = () => 30_000
/** The most rows one request may name. */
const MOST_ROWS = 100

const seconds = () => Math.floor(Date.now() / 1000)

/**
 * Keeps the open rows of a page current. Only rows already on screen are read,
 * and each newer copy takes the place of its older one: nothing moves, joins or
 * leaves while a person reads.
 */
export function LiveRows<Row extends { id: string }>({
  api,
  rows,
  isLive,
  children,
}: {
  api: ListViewApi
  rows: Row[]
  isLive: (row: Row) => boolean
  children: (rows: Row[]) => ReactNode
}) {
  const [start] = useState(() => ({
    copies: { of: rows, rows: [] as Row[] },
    at: seconds(),
  }))
  const read = useCallback(
    async ({
      signal,
    }: LiveSnapshotRequest): Promise<
      LiveSnapshotResult<{ of: Row[]; rows: Row[] }>
    > => {
      const ids = rows.filter(isLive).map(({ id }) => id)
      const result = await api.list<ListPage<Row>>(
        { view: undefined, ids: ids.slice(0, MOST_ROWS) },
        { signal }
      )
      return result.error
        ? { kind: 'error' }
        : {
            kind: 'ok',
            data: { of: rows, rows: result.data.data },
            etag: null,
            serverNow: seconds(),
          }
    },
    [api, rows, isLive]
  )
  const [finished, setFinished] = useState<Row[] | null>(null)
  const live = useLiveSnapshot(
    start.copies,
    start.at,
    'ok',
    finished !== rows && rows.some(isLive),
    read,
    everyHalfMinute
  )

  const { data } = live
  const current = useMemo(() => {
    // Copies of an earlier page say nothing about this one.
    if (data.of !== rows || data.rows.length === 0) return rows
    const newer = new Map(data.rows.map((row) => [row.id, row]))
    return rows.map((row) => newer.get(row.id) ?? row)
  }, [data, rows])
  if (current !== rows && finished !== rows && !current.some(isLive))
    setFinished(rows)

  // The clock of the poll ticks every second; the rows are drawn only anew.
  const drawn = useMemo(() => children(current), [children, current])
  return (
    <>
      {live.failed ? (
        <p role="status" className="text-fg-muted text-caption pb-2">
          The newest changes could not be loaded. Trying again.
        </p>
      ) : null}
      {drawn}
    </>
  )
}
