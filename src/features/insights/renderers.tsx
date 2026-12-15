import type * as React from 'react'
import type { InsightSize } from '@876/projects/contracts'
import type { MetricDirection, MetricResult } from '@876/projects/metrics'

import {
  InsightList,
  InsightProgress,
  InsightTile,
  InsightValue,
  InsightZeroSummary,
  metricInsight,
  type InsightState,
} from '@/design-system/insights'
import { NextIssuesTile } from '@/features/projects/components/next-issues-tile'
import { UsageWidget } from '@/features/usage/usage-widget'
import { metricCount } from '@/features/projects/headline-metrics'
import type { TileData } from './data'

export type InsightRenderProps = {
  title: string
  size: InsightSize
  /** The tile's scope and period, in words. */
  caption?: React.ReactNode
  action?: React.ReactNode
  data: TileData | undefined
}

export type InsightRenderer = (props: InsightRenderProps) => React.ReactElement

const NOT_LOADED: InsightState = {
  kind: 'empty',
  message: 'Numbers appear after you select Done.',
}

function Tile({
  props,
  state,
  children,
}: {
  props: InsightRenderProps
  state: InsightState
  children?: React.ReactNode
}) {
  return (
    <InsightTile
      title={props.title}
      size={props.size}
      period={props.caption}
      action={props.action}
      state={state}
    >
      {children}
    </InsightTile>
  )
}

/** The state a tile shows when its data is not the kind it draws. */
function fallbackState(data: TileData | undefined): InsightState {
  return data?.kind === 'state' ? data.state : NOT_LOADED
}

/** The first result that cannot be shown, as tile state. */
function unavailableState(
  results: readonly MetricResult[],
  label: string
): InsightState | null {
  const result = results.find((entry) => entry.status === 'unavailable')
  return result
    ? metricInsight(result, { label, direction: 'neutral' }).state
    : null
}

/** One number; counts may carry a tone when above zero. */
function metricTile(options: {
  label: string
  direction: MetricDirection
  tone?: 'warning' | 'negative'
}): InsightRenderer {
  return function MetricTile(props) {
    if (props.data?.kind !== 'metrics')
      return <Tile props={props} state={fallbackState(props.data)} />
    const result = props.data.results[0]
    if (!result) return <Tile props={props} state={NOT_LOADED} />
    const insight = metricInsight(result, options)
    // A count with no group is zero, not missing.
    const zeroCount = insight.state.kind === 'empty' && result.status === 'ok'
    const count = options.tone ? metricCount(result) : null
    return (
      <Tile
        props={props}
        state={
          zeroCount && result.unit === 'count'
            ? { kind: 'ready' }
            : insight.state
        }
      >
        <InsightValue
          value={insight.value ?? '0'}
          change={insight.change}
          tone={count !== null && count > 0n ? options.tone : undefined}
        />
      </Tile>
    )
  }
}

export const openIssuesTile = metricTile({
  label: 'open Issues',
  direction: 'neutral',
})
export const inProgressTile = metricTile({
  label: 'Issues in progress',
  direction: 'neutral',
})
export const blockedTile = metricTile({
  label: 'blocked Issues',
  direction: 'down-is-good',
  tone: 'warning',
})
export const overdueTile = metricTile({
  label: 'overdue Issues',
  direction: 'down-is-good',
  tone: 'negative',
})
export const dueSoonTile = metricTile({
  label: 'due Issues',
  direction: 'neutral',
})
export const completedTile = metricTile({
  label: 'completed Issues',
  direction: 'up-is-good',
})
export const cycleTimeTile = metricTile({
  label: 'cycle time',
  direction: 'down-is-good',
})
export const leadTimeTile = metricTile({
  label: 'lead time',
  direction: 'down-is-good',
})
export const reopenRateTile = metricTile({
  label: 'reopen rate',
  direction: 'down-is-good',
})
export const projectsAtRiskTile = metricTile({
  label: 'Projects at risk',
  direction: 'down-is-good',
  tone: 'warning',
})
export const runningAgentsTile = metricTile({
  label: 'running agents',
  direction: 'neutral',
})
export const failedExecutionsTile = metricTile({
  label: 'failed agent sessions',
  direction: 'down-is-good',
  tone: 'negative',
})

export const confirmedWorkersTile = metricTile({
  label: 'confirmed running workers',
  direction: 'neutral',
})
export const queuedRequestsTile = metricTile({
  label: 'queued worker requests',
  direction: 'down-is-good',
  tone: 'warning',
})
export const agentSuccessRateTile = metricTile({
  label: 'agent session success rate',
  direction: 'up-is-good',
})
export const freeWorkerSlotsTile = metricTile({
  label: 'free worker slots',
  direction: 'neutral',
})
export const quotaRemainingTile = metricTile({
  label: 'quota remaining',
  direction: 'up-is-good',
})

/** Reads `project-completion` then `project-scope`. */
export const projectProgressTile: InsightRenderer = (props) => {
  if (props.data?.kind !== 'metrics')
    return <Tile props={props} state={fallbackState(props.data)} />
  const [completion, scope] = props.data.results
  if (!completion || !scope) return <Tile props={props} state={NOT_LOADED} />
  const total = Number(metricCount(scope) ?? 0n)
  if (scope.status === 'ok' && total === 0)
    return (
      <Tile props={props} state={{ kind: 'ready' }}>
        <InsightZeroSummary>No Issues yet</InsightZeroSummary>
      </Tile>
    )
  const unavailable = unavailableState([completion, scope], 'progress')
  if (unavailable) return <Tile props={props} state={unavailable} />
  // Completion is in basis points of the scope.
  const completed = Math.round(
    (Number(metricCount(completion) ?? 0n) * total) / 10_000
  )
  return (
    <Tile props={props} state={{ kind: 'ready' }}>
      <InsightProgress
        label={`${props.title} progress`}
        completed={completed}
        total={total}
      />
    </Tile>
  )
}

/** Reads `scope-added` then `scope-removed`. */
export const scopeChangeTile: InsightRenderer = (props) => {
  if (props.data?.kind !== 'metrics')
    return <Tile props={props} state={fallbackState(props.data)} />
  const [added, removed] = props.data.results
  if (!added || !removed) return <Tile props={props} state={NOT_LOADED} />
  const unavailable = unavailableState([added, removed], 'scope change')
  if (unavailable) return <Tile props={props} state={unavailable} />
  const addedCount = metricCount(added) ?? 0n
  const removedCount = metricCount(removed) ?? 0n
  return (
    <Tile props={props} state={{ kind: 'ready' }}>
      {addedCount === 0n && removedCount === 0n ? (
        <InsightZeroSummary>No scope change</InsightZeroSummary>
      ) : (
        <p className="text-small flex flex-wrap gap-x-3 tabular-nums">
          <span>{String(addedCount)} added</span>
          <span>{String(removedCount)} removed</span>
        </p>
      )}
    </Tile>
  )
}

function listTile(emptyMessage: string): InsightRenderer {
  return function ListTile(props) {
    if (props.data?.kind !== 'list')
      return <Tile props={props} state={fallbackState(props.data)} />
    return (
      <Tile props={props} state={{ kind: 'ready' }}>
        <InsightList
          rows={props.data.rows}
          maxItems={props.data.rows.length}
          emptyMessage={emptyMessage}
        />
        {props.data.seeAllHref ? (
          <a
            href={props.data.seeAllHref}
            className="text-small inline-flex min-h-11 items-center underline"
          >
            View all
          </a>
        ) : null}
      </Tile>
    )
  }
}

export const assignedWorkTile = listTile('Nothing assigned to you.')
export const upcomingEventsTile = listTile('No upcoming events.')

export const nextIssuesTile: InsightRenderer = (props) =>
  props.data?.kind === 'next-issues' ? (
    <NextIssuesTile
      state={props.data.state}
      title={props.title}
      size={props.size}
      period={props.caption}
      action={props.action}
    />
  ) : (
    <Tile props={props} state={fallbackState(props.data)} />
  )

/** The AI usage sheet drawn inline; it reads its own summary so it stays current. */
export const aiUsageTile: InsightRenderer = (props) => (
  <UsageWidget
    title={props.title}
    size={props.size}
    caption={props.caption}
    action={props.action}
  />
)
