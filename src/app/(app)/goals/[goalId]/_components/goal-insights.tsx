import Link from 'next/link'
import { encodeIssueFilterParam } from '@876/projects/contracts'
import type { Goal, GoalSummary, IssueFilter } from '@876/projects/contracts'
import type { MetricQuery, MetricResult } from '@876/projects/metrics'

import {
  InsightGrid,
  InsightList,
  InsightProgress,
  InsightTile,
  InsightValue,
  InsightZeroSummary,
  metricInsight,
  type InsightListRow,
} from '@/design-system/insights'
import { HatchBar } from '@/design-system/data/hatch-bar'
import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from '@/features/projects/format-date'
import {
  headlineMetric,
  metricCount,
  type HeadlineMetrics,
} from '@/features/projects/headline-metrics'

const DAY = 86_400
const LAST_30_DAYS = { kind: 'period', period: 'last-30-days' } as const

/** The one metric batch behind a Goal overview. */
export function goalMetricQuery(goalId: string): MetricQuery {
  return {
    scope: { type: 'goal', id: goalId },
    metrics: [
      { key: 'issues-open' },
      { key: 'issues-in-progress' },
      { key: 'issues-blocked' },
      { key: 'issues-overdue' },
      {
        key: 'issues-completed',
        window: LAST_30_DAYS,
        compare: 'previous-period',
      },
      { key: 'scope-added', window: LAST_30_DAYS },
      { key: 'scope-removed', window: LAST_30_DAYS },
    ],
  }
}

type IssueView =
  'all' | 'open' | 'in-progress' | 'blocked' | 'overdue' | 'completed'

/**
 * The Issues list narrowed to the Issues assigned directly to one Goal, plus
 * those of `childGoalIds` when the number being opened rolls them up.
 */
export function goalIssuesHref(
  goal: { id: string; projectId: string },
  view: IssueView,
  now: number,
  childGoalIds: readonly string[] = []
): string {
  const children: IssueFilter['root']['children'] = [
    childGoalIds.length
      ? {
          kind: 'condition',
          field: 'goal',
          operator: 'isAnyOf',
          value: [goal.id, ...childGoalIds],
        }
      : { kind: 'condition', field: 'goal', operator: 'is', value: goal.id },
  ]
  if (view === 'blocked')
    children.push({
      kind: 'condition',
      field: 'blocked',
      operator: 'is',
      value: true,
    })
  if (view === 'overdue')
    children.push({
      kind: 'condition',
      field: 'dueDate',
      operator: 'before',
      value: now,
    })
  const status =
    view === 'in-progress'
      ? 'started'
      : view === 'completed' || view === 'all'
        ? view
        : 'active'
  const params = new URLSearchParams({
    project: goal.projectId,
    status,
    f: encodeIssueFilterParam({
      v: 1,
      root: { kind: 'group', op: 'and', children },
    }),
  })
  return `/issues?${params.toString()}`
}

/**
 * Whole UTC days from today to the target date. A target is a calendar date,
 * so the day it names is not late.
 */
export function targetDays(targetDate: number, now: number): number {
  return Math.floor(targetDate / DAY) - Math.floor(now / DAY)
}

function days(count: number) {
  return `${count} ${count === 1 ? 'day' : 'days'}`
}

export function targetStatus(
  targetDate: number,
  now: number
): { text: string; tone?: 'warning' | 'negative' } {
  const left = targetDays(targetDate, now)
  if (left < 0) return { text: `${days(-left)} late`, tone: 'negative' }
  if (left === 0) return { text: 'Due today', tone: 'warning' }
  return {
    text: `${days(left)} left`,
    tone: left <= 7 ? 'warning' : undefined,
  }
}

export function GoalProgressTile({
  goal,
  summary,
  now,
}: {
  goal: { id: string; projectId: string }
  summary: GoalSummary | null
  now: number
}) {
  // The summary rolls up child Goals, so its drill-downs include them.
  const childIds = summary?.childGoals.map((child) => child.id) ?? []
  return (
    <InsightTile
      title="Progress"
      state={
        summary
          ? { kind: 'ready' }
          : { kind: 'unavailable', reason: 'Progress unavailable' }
      }
      action={
        <Link
          className="underline"
          href={goalIssuesHref(goal, 'all', now, childIds)}
        >
          View Issues
        </Link>
      }
    >
      {summary ? (
        summary.issueCount === 0 ? (
          <InsightZeroSummary>No Issues yet</InsightZeroSummary>
        ) : (
          <>
            <InsightProgress
              label="Goal progress"
              completed={summary.completedIssueCount}
              total={summary.issueCount}
            />
            <Link
              className="text-small inline-flex min-h-11 items-center underline"
              href={goalIssuesHref(goal, 'completed', now, childIds)}
            >
              Completed Issues
            </Link>
          </>
        )
      ) : null}
    </InsightTile>
  )
}

export function GoalTargetTile({
  goal,
  now,
}: {
  goal: Pick<Goal, 'targetDate' | 'status'>
  now: number
}) {
  // A finished or canceled Goal is neither running out of time nor late.
  const status =
    goal.targetDate !== null && goal.status === 'open'
      ? targetStatus(goal.targetDate, now)
      : null
  return (
    <InsightTile title="Target date" state={{ kind: 'ready' }}>
      {goal.targetDate === null ? (
        <InsightZeroSummary>No target date</InsightZeroSummary>
      ) : (
        <div className="space-y-1">
          <p className="text-body">{formatDate(goal.targetDate)}</p>
          {status ? (
            <p
              data-tone={status.tone}
              className={
                status.tone
                  ? 'text-small text-(--tone-fg)'
                  : 'text-small text-fg-muted'
              }
            >
              {status.text}
            </p>
          ) : null}
        </div>
      )}
    </InsightTile>
  )
}

const HEADLINES = [
  {
    key: 'issues-open',
    title: 'Open',
    label: 'open Issues',
    view: 'open',
    direction: 'neutral',
    tone: undefined,
  },
  {
    key: 'issues-in-progress',
    title: 'In progress',
    label: 'Issues in progress',
    view: 'in-progress',
    direction: 'neutral',
    tone: undefined,
  },
  {
    key: 'issues-blocked',
    title: 'Blocked',
    label: 'blocked Issues',
    view: 'blocked',
    direction: 'down-is-good',
    tone: 'warning',
  },
  {
    key: 'issues-overdue',
    title: 'Overdue',
    label: 'overdue Issues',
    view: 'overdue',
    direction: 'down-is-good',
    tone: 'negative',
  },
  {
    key: 'issues-completed',
    title: 'Completed in 30 days',
    label: 'completed Issues',
    view: 'completed',
    direction: 'up-is-good',
    tone: undefined,
  },
] as const

function ScopeChangeTile({ metrics }: { metrics: HeadlineMetrics }) {
  const added = headlineMetric(metrics, 'scope-added')
  const removed = headlineMetric(metrics, 'scope-removed')
  const unavailable: MetricResult | undefined = [added, removed].find(
    (result) => result.status === 'unavailable'
  )
  const addedCount = metricCount(added) ?? 0n
  const removedCount = metricCount(removed) ?? 0n
  return (
    <InsightTile
      title="Scope change in 30 days"
      size="compact"
      state={
        unavailable
          ? metricInsight(unavailable, {
              label: 'scope change',
              direction: 'neutral',
            }).state
          : { kind: 'ready' }
      }
    >
      {unavailable ? null : addedCount === 0n && removedCount === 0n ? (
        <InsightZeroSummary>No scope change</InsightZeroSummary>
      ) : (
        <p className="text-small flex flex-wrap gap-x-3 tabular-nums">
          <span>{String(addedCount)} added</span>
          <span>{String(removedCount)} removed</span>
        </p>
      )}
    </InsightTile>
  )
}

export function GoalHeadlineGrid({
  goal,
  metrics,
  now,
}: {
  goal: { id: string; projectId: string }
  metrics: HeadlineMetrics
  now: number
}) {
  return (
    <InsightGrid
      aria-label="Headline numbers"
      className="grid-cols-1 gap-4 sm:grid-cols-3"
    >
      {HEADLINES.map((headline) => {
        const result = headlineMetric(metrics, headline.key)
        const insight = metricInsight(result, {
          label: headline.label,
          direction: headline.direction,
        })
        // A count with no group is zero, not missing.
        const ready = result.status === 'ok'
        const value = ready ? (insight.value ?? '0') : undefined
        const count = metricCount(result)
        return (
          <InsightTile
            key={headline.key}
            title={headline.title}
            size="compact"
            state={ready ? { kind: 'ready' } : insight.state}
          >
            {value !== undefined ? (
              <Link
                href={goalIssuesHref(goal, headline.view, now)}
                aria-label={`${headline.title}: ${value}, show Issues`}
                className="block min-h-11"
              >
                <InsightValue
                  value={value}
                  tone={
                    count !== null && count > 0n ? headline.tone : undefined
                  }
                  change={insight.change}
                />
              </Link>
            ) : null}
          </InsightTile>
        )
      })}
      <ScopeChangeTile metrics={metrics} />
    </InsightGrid>
  )
}

/** An open child Goal is at risk once its target date has passed. */
function isAtRisk(goal: Goal, now: number) {
  return (
    goal.status === 'open' &&
    goal.targetDate !== null &&
    targetDays(goal.targetDate, now) < 0
  )
}

export function GoalAttentionTile({
  goal,
  metrics,
  childGoals,
  now,
}: {
  goal: { id: string; projectId: string }
  metrics: HeadlineMetrics
  /** Child Goal records with target dates; null when they could not be loaded. */
  childGoals: readonly Goal[] | null
  now: number
}) {
  const rows: InsightListRow[] = []
  const unknown: string[] = []
  for (const [key, view, word, tone] of [
    ['issues-blocked', 'blocked', 'blocked', 'warning'],
    ['issues-overdue', 'overdue', 'overdue', 'negative'],
  ] as const) {
    const count = metricCount(headlineMetric(metrics, key))
    if (count === null) unknown.push(`${word} Issues`)
    else if (count > 0n)
      rows.push({
        key: view,
        href: goalIssuesHref(goal, view, now),
        title: `${count} ${word} ${count === 1n ? 'Issue' : 'Issues'}`,
        tone,
      })
  }
  if (childGoals === null) unknown.push('child Goal dates')
  else
    for (const child of childGoals) {
      if (!isAtRisk(child, now)) continue
      rows.push({
        key: child.id,
        href: `/goals/${encodeURIComponent(child.id)}`,
        title: `${child.name} is at risk`,
        meta: targetStatus(child.targetDate!, now).text,
        tone: 'warning',
      })
    }
  return (
    <InsightTile title="Needs attention" size="wide" state={{ kind: 'ready' }}>
      {rows.length || !unknown.length ? (
        <InsightList
          rows={rows}
          maxItems={rows.length}
          emptyMessage="Nothing needs attention."
        />
      ) : null}
      {unknown.length ? (
        <p role="status" className="text-small text-fg-muted">
          Could not check {unknown.join(', ')}.
        </p>
      ) : null}
    </InsightTile>
  )
}

export function GoalChildGoalsTile({
  childGoals,
}: {
  childGoals: GoalSummary['childGoals']
}) {
  if (childGoals.length === 0) return null
  return (
    <InsightTile title="Child Goals" size="wide" state={{ kind: 'ready' }}>
      <ul className="divide-line divide-y">
        {childGoals.map((child) => (
          <li key={child.id} className="space-y-1 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href={`/goals/${encodeURIComponent(child.id)}`}
                className="text-small font-medium hover:underline"
              >
                {child.name}
              </Link>
              <Badge
                tone={
                  child.status === 'completed'
                    ? 'positive'
                    : child.status === 'canceled'
                      ? 'neutral'
                      : 'info'
                }
              >
                {child.status === 'completed'
                  ? 'Completed'
                  : child.status === 'canceled'
                    ? 'Canceled'
                    : 'Open'}
              </Badge>
            </div>
            <HatchBar
              label={`${child.name} progress`}
              value={child.progress.progressPercent}
              tone="positive"
            />
            <p className="text-caption text-fg-muted tabular-nums">
              {`${child.progress.completedIssueCount} of ${child.progress.issueCount} issues complete · ${child.progress.progressPercent}%`}
            </p>
          </li>
        ))}
      </ul>
    </InsightTile>
  )
}
