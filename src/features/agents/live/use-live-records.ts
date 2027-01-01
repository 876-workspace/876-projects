'use client'

import { useCallback, useRef, useState } from 'react'
import {
  compareLiveAgents,
  LIVE_LIMITS,
  type LiveAgent,
  type LiveCursorList,
  type LiveDeleted,
  type LiveOrchestrator,
  type LiveScope,
} from '@876/projects/contracts'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'
import type { LiveRecords, LiveRecordsOptions } from '@/types/live-records'
import { applyLiveChanges } from './apply-live-changes'

const BUSY_INTERVAL_MS = 15_000
const QUIET_INTERVAL_MS = 60_000
const FULL_READ_AFTER_MS = 10 * 60_000
const MOST_RECORDS = 100

type LiveRecord = LiveOrchestrator | LiveAgent
type Snapshot = {
  /** The list these records are of. */
  of: string
  records: LiveRecord[]
  orchestrator: LiveOrchestrator | null
  cursor: string | null
  /** When the whole list was last read, in milliseconds. */
  readAt: number
}

const NONE: never[] = []

class Refused {
  constructor(readonly status: number) {}
}

async function read<T>(
  path: string,
  query: URLSearchParams,
  signal: AbortSignal
): Promise<T> {
  const response = await fetch(`/api/live/${path}?${query}`, {
    signal,
    cache: 'no-store',
  })
  if (!response.ok) throw new Refused(response.status)
  return (await response.json()).data
}

/** All pages, up to `MOST_RECORDS`. The cursor is that of the first page. */
async function readPages<T extends LiveRecord>(
  path: string,
  query: URLSearchParams,
  pageSize: number,
  signal: AbortSignal
) {
  const records: T[] = []
  let cursor: string | null = null
  let after: string | undefined
  do {
    const page = new URLSearchParams(query)
    page.set('limit', String(Math.min(pageSize, MOST_RECORDS - records.length)))
    if (after) page.set('starting_after', after)
    const list: LiveCursorList<T> = await read(path, page, signal)
    if (!after) cursor = list.cursor
    records.push(...list.data)
    after = list.has_more ? list.data.at(-1)?.id : undefined
  } while (after && records.length < MOST_RECORDS)
  return { records, cursor }
}

/** The running and queued agents, and the first page of the others. */
async function readAgents(orchestrator: string, signal: AbortSignal) {
  const path = `orchestrators/${encodeURIComponent(orchestrator)}/agents`
  const busy = await readPages<LiveAgent>(
    path,
    new URLSearchParams([
      ['state[]', 'running'],
      ['state[]', 'queued'],
    ]),
    LIVE_LIMITS.agents.max,
    signal
  )
  const others = await read<LiveCursorList<LiveAgent>>(
    path,
    new URLSearchParams([
      ['state[]', 'failed'],
      ['state[]', 'finished'],
    ]),
    signal
  )
  // An agent that ended between the two reads is in both; the later one holds.
  const byId = new Map(
    [...busy.records, ...others.data].map((agent) => [agent.id, agent])
  )
  return {
    records: [...byId.values()].sort(compareLiveAgents),
    cursor: busy.cursor,
  }
}

async function readList(
  of: string,
  orchestrator: string | undefined,
  scope: LiveScope | undefined,
  expand: readonly string[] | undefined,
  held: Snapshot | null,
  signal: AbortSignal
): Promise<Snapshot> {
  const readAt = Date.now()
  const list = orchestrator
    ? await readAgents(orchestrator, signal)
    : await readPages<LiveOrchestrator>(
        'orchestrators',
        new URLSearchParams([
          ...(scope ? [['scope', scope]] : []),
          ...(expand ?? []).map((path) => ['expand[]', path]),
        ]),
        LIVE_LIMITS.orchestrators.max,
        signal
      )
  return { of, ...list, orchestrator: held?.orchestrator ?? null, readAt }
}

/**
 * The changes with each Goal as the held list has it, because `changes` cannot
 * expand one. Null when a record names a Goal that no held record does.
 */
function withHeldGoals(
  held: readonly LiveRecord[],
  changes: readonly (LiveRecord | LiveDeleted)[]
) {
  const goals = new Map<string, LiveOrchestrator['goal']>()
  for (const record of held)
    if (record.object === 'live.orchestrator' && record.goal)
      goals.set(
        typeof record.goal === 'string' ? record.goal : record.goal.id,
        record.goal
      )
  let unknown = false
  const named = changes.map((change) => {
    if (
      change.object !== 'live.orchestrator' ||
      'deleted' in change ||
      typeof change.goal !== 'string'
    )
      return change
    const goal = goals.get(change.goal)
    if (!goal) unknown = true
    return goal ? { ...change, goal } : change
  })
  return unknown ? null : named
}

/** The held list brought up to date, or null when it has to be read again. */
async function readChanges(
  held: Snapshot,
  orchestrator: string | undefined,
  scope: LiveScope | undefined,
  expand: readonly string[] | undefined,
  signal: AbortSignal
): Promise<Snapshot | null> {
  if (!held.cursor || Date.now() - held.readAt >= FULL_READ_AFTER_MS)
    return null
  const query = new URLSearchParams({ since: held.cursor })
  if (orchestrator) query.set('orchestrator', orchestrator)
  else if (scope) query.set('scope', scope)
  let changes: LiveCursorList<LiveRecord | LiveDeleted>
  try {
    changes = await read('changes', query, signal)
  } catch (error) {
    if (error instanceof Refused && error.status === 410) return null
    throw error
  }
  // No cursor means that more changed than one answer holds.
  if (!changes.cursor) return null
  const data = expand?.includes('data.goal')
    ? withHeldGoals(held.records, changes.data)
    : changes.data
  if (!data) return null
  const records = applyLiveChanges<LiveRecord>(
    held.records,
    data,
    orchestrator ? 'live.agent' : 'live.orchestrator'
  )
  const parent = changes.data.find(
    (change): change is LiveOrchestrator =>
      change.id === orchestrator &&
      change.object === 'live.orchestrator' &&
      !('deleted' in change)
  )
  return {
    ...held,
    records: records === held.records ? held.records : [...records],
    orchestrator: parent ?? held.orchestrator,
    cursor: changes.cursor,
  }
}

const isBusy = ({ state, agent_counts }: LiveRecord) =>
  state === 'running' ||
  state === 'queued' ||
  agent_counts.running + agent_counts.queued > 0

const pollInterval = ({ records }: Snapshot) =>
  records.some(isBusy) ? BUSY_INTERVAL_MS : QUIET_INTERVAL_MS

/**
 * The live records, kept current with changes. Without `orchestrator` it holds
 * the orchestrators, with it the agents of that orchestrator.
 */
export function useLiveRecords(
  options: LiveRecordsOptions<LiveOrchestrator> & { orchestrator?: undefined }
): LiveRecords<LiveOrchestrator>
export function useLiveRecords(
  options: LiveRecordsOptions<LiveAgent> & { orchestrator: string }
): LiveRecords<LiveAgent>
export function useLiveRecords({
  orchestrator,
  scope,
  initial,
  enabled,
  expand,
}: LiveRecordsOptions<LiveRecord> & {
  orchestrator?: string
}): LiveRecords<LiveRecord> {
  const of = orchestrator ?? `scope:${scope ?? 'mine'}`
  const [start] = useState(() => {
    const readAt = Date.now()
    const snapshot: Snapshot = {
      of,
      records: initial?.data ?? [],
      orchestrator: null,
      cursor: initial?.cursor ?? null,
      readAt,
    }
    return { snapshot, at: initial ? Math.floor(readAt / 1000) : null }
  })
  const held = useRef(start.snapshot)

  const fetchSnapshot = useCallback(
    async ({
      signal,
    }: LiveSnapshotRequest): Promise<LiveSnapshotResult<Snapshot>> => {
      const before = held.current.of === of ? held.current : null
      try {
        const next =
          (before &&
            (await readChanges(before, orchestrator, scope, expand, signal))) ||
          (await readList(of, orchestrator, scope, expand, before, signal))
        // The poll drops an aborted answer, so the cursor must not move.
        if (!signal.aborted) held.current = next
        return {
          kind: 'ok',
          data: next,
          etag: null,
          serverNow: Math.floor(Date.now() / 1000),
        }
      } catch (error) {
        if (!(error instanceof Refused)) throw error
        return error.status === 401 || error.status === 403
          ? { kind: 'auth', status: error.status }
          : { kind: 'error', status: error.status }
      }
    },
    [of, orchestrator, scope, expand]
  )
  const live = useLiveSnapshot(
    start.snapshot,
    start.at,
    initial ? 'ok' : 'error',
    enabled,
    fetchSnapshot,
    pollInterval
  )
  // Until the new list is read, the records of the one before are not shown.
  const current = live.data.of === of ? live.data : null
  return {
    records: current?.records ?? NONE,
    orchestrator: current?.orchestrator ?? null,
    now: live.now,
    failed: live.failed,
    authRequired: live.authRequired,
    retry: live.retry,
  }
}
