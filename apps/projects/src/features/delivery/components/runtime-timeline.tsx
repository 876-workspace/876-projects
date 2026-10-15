'use client'

import { Fragment, useMemo, useState } from 'react'
import type {
  ExecutionItemContract,
  ExecutionTimelineContract,
  ExecutionTurnContract,
  TimelineEntryContract,
} from '@876/projects/contracts'

const KIND_GROUPS = [
  { key: 'tools', label: 'Tools', kinds: ['tool_call', 'command', 'edit', 'mcp_call'] },
  { key: 'models', label: 'Models', kinds: ['model_call'] },
  { key: 'approvals', label: 'Approvals', kinds: ['approval'] },
  { key: 'subagents', label: 'Subagents', kinds: ['subagent'] },
  { key: 'compaction', label: 'Compaction', kinds: ['compaction'] },
  { key: 'errors', label: 'Errors', kinds: ['error'] },
  { key: 'semantic', label: 'Semantic', kinds: ['semantic'] },
] as const

const PAGE_SIZE = 100
const GAP_SECONDS = 60

function formatAge(seconds: number): string {
  if (seconds < 0) seconds = 0
  if (seconds < 60) return `${Math.floor(seconds)}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`
  return `${Math.floor(seconds / 86400)}d`
}

function formatTime(at: number): string {
  return new Date(at * 1000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function entryKind(entry: TimelineEntryContract): string {
  if (entry.entry === 'item') return entry.item.kind
  if (entry.entry === 'semantic') return 'semantic'
  return 'turn'
}

function entryTime(entry: TimelineEntryContract): number {
  if (entry.entry === 'turn') return entry.turn.startedAt
  if (entry.entry === 'item') return entry.item.startedAt
  return entry.occurredAt
}

function statusTone(status: string): string {
  if (status === 'failed') return 'text-bad'
  if (status === 'completed') return 'text-good'
  if (status === 'in_progress') return 'text-info'
  return 'text-fg-muted'
}

function ItemRow({ item }: { item: ExecutionItemContract }) {
  const duration =
    item.endedAt !== null ? Math.max(0, item.endedAt - item.startedAt) : null
  return (
    <li className="flex min-w-0 items-baseline gap-2 py-1 text-sm">
      <span className="text-fg-muted w-16 shrink-0 tabular-nums text-xs">
        {formatTime(item.startedAt)}
      </span>
      <span className="text-fg min-w-0 flex-1 truncate" title={item.title}>
        {item.title}
      </span>
      <span className="text-fg-muted shrink-0 text-xs">{item.kind}</span>
      {duration !== null ? (
        <span className="text-fg-muted w-10 shrink-0 text-right tabular-nums text-xs">
          {formatAge(duration)}
        </span>
      ) : null}
      <span className={`shrink-0 text-xs ${statusTone(item.status)}`}>
        {item.status === 'in_progress' ? 'running' : item.status}
      </span>
    </li>
  )
}

function SemanticRow({
  entry,
}: {
  entry: Extract<TimelineEntryContract, { entry: 'semantic' }>
}) {
  return (
    <li className="flex min-w-0 items-baseline gap-2 py-1 text-sm">
      <span className="text-fg-muted w-16 shrink-0 tabular-nums text-xs">
        {formatTime(entry.occurredAt)}
      </span>
      <span className="text-fg min-w-0 flex-1 truncate" title={entry.title}>
        {entry.title}
      </span>
      <span className="text-fg-muted shrink-0 text-xs">{entry.source}</span>
      <span className={`shrink-0 text-xs ${statusTone(entry.status)}`}>
        {entry.status === 'in_progress' ? 'open' : entry.status}
      </span>
    </li>
  )
}

export function RuntimeTimeline({
  timeline,
}: {
  timeline: ExecutionTimelineContract
}) {
  const [disabled, setDisabled] = useState<Set<string>>(new Set())
  const [expandedTurns, setExpandedTurns] = useState<Set<string>>(new Set())
  const [visible, setVisible] = useState(PAGE_SIZE)

  const kindsByGroup = useMemo(() => {
    const map = new Map<string, string>()
    for (const group of KIND_GROUPS)
      for (const kind of group.kinds) map.set(kind, group.key)
    return map
  }, [])

  const entries = useMemo(
    () =>
      timeline.entries.filter((entry) => {
        const group = kindsByGroup.get(entryKind(entry))
        return group === undefined || !disabled.has(group)
      }),
    [timeline.entries, kindsByGroup, disabled]
  )

  const turnsById = useMemo(
    () => new Map(timeline.turns.map((turn) => [turn.id, turn])),
    [timeline.turns]
  )

  function toggleGroup(key: string) {
    setDisabled((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function toggleTurn(id: string) {
    setExpandedTurns((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const shown = entries.slice(0, visible)

  return (
    <section aria-label="Runtime timeline" className="min-w-0">
      <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Kind filters">
        {KIND_GROUPS.map((group) => {
          const off = disabled.has(group.key)
          return (
            <button
              key={group.key}
              type="button"
              aria-pressed={!off}
              onClick={() => toggleGroup(group.key)}
              className={
                off
                  ? 'border-line text-fg-muted rounded-full border px-2 py-1 text-xs line-through'
                  : 'bg-surface-2 text-fg rounded-full px-2 py-1 text-xs'
              }
            >
              {group.label}
            </button>
          )
        })}
      </div>
      <ol className="divide-line divide-y">
        {shown.map((entry, index) => {
          const previous = index > 0 ? shown[index - 1]! : null
          const gap =
            previous !== null ? entryTime(entry) - entryTime(previous) : 0
          const turn =
            entry.entry === 'item' && entry.item.turnId
              ? turnsById.get(entry.item.turnId)
              : undefined
          const previousTurnId =
            previous?.entry === 'item' ? previous.item.turnId : null
          const turnId =
            entry.entry === 'item' ? entry.item.turnId : null
          const turnChanged =
            turn !== undefined &&
            turnId !== null &&
            turnId !== previousTurnId
          const turnOpen = turn ? expandedTurns.has(turn.id) : true
          return (
            <Fragment key={entryKey(entry, index)}>
              {gap >= GAP_SECONDS ? (
                <li
                  aria-label={`Quiet gap of ${formatAge(gap)}`}
                  className="text-fg-muted py-1 text-xs"
                >
                  Quiet · {formatAge(gap)}
                </li>
              ) : null}
              {turnChanged && turn ? (
                <TurnHeader
                  turn={turn}
                  expanded={turnOpen}
                  onToggle={() => toggleTurn(turn.id)}
                />
              ) : null}
              {entry.entry === 'item' && turnOpen ? (
                <ItemRow item={entry.item} />
              ) : null}
              {entry.entry === 'semantic' ? (
                <SemanticRow entry={entry} />
              ) : null}
            </Fragment>
          )
        })}
      </ol>
      {entries.length > visible ? (
        <button
          type="button"
          onClick={() => setVisible((count) => count + PAGE_SIZE)}
          className="text-fg mt-2 min-h-11 text-sm underline underline-offset-4"
        >
          Show more ({entries.length - visible} remaining)
        </button>
      ) : null}
      {timeline.hasMore ? (
        <p className="text-fg-muted mt-2 text-xs">
          The server holds more entries — narrow the filters to see older
          activity.
        </p>
      ) : null}
      {entries.length === 0 ? (
        <p className="text-fg-muted text-sm">
          No runtime entries match these filters.
        </p>
      ) : null}
    </section>
  )
}

function entryKey(entry: TimelineEntryContract, index: number): string {
  if (entry.entry === 'item') return `item:${entry.item.id}`
  if (entry.entry === 'turn') return `turn:${entry.turn.id}`
  return `semantic:${entry.id}:${index}`
}

function TurnHeader({
  turn,
  expanded,
  onToggle,
}: {
  turn: ExecutionTurnContract
  expanded: boolean
  onToggle: () => void
}) {
  return (
    <li className="pt-2">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="text-fg flex min-h-11 w-full items-center gap-2 text-left text-sm font-medium"
      >
        <span aria-hidden>{expanded ? '▾' : '▸'}</span>
        Turn · {formatTime(turn.startedAt)}
        {turn.stopReason ? (
          <span className="text-fg-muted text-xs font-normal">
            {turn.stopReason}
          </span>
        ) : (
          <span className="text-info text-xs font-normal">open</span>
        )}
      </button>
    </li>
  )
}
