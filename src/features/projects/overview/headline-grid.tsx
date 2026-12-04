import type { MetricDirection, MetricResult } from '@876/projects/metrics'
import Link from 'next/link'

import {
  InsightGrid,
  InsightTile,
  InsightValue,
  metricInsight,
  type InsightState,
} from '@/design-system/insights'

import { projectIssuesHref, type ProjectIssueView } from './overview-model.js'

/** The batch for one Project, or why it failed. A failure never breaks the page. */
export type ProjectMetrics =
  | { status: 'ok'; results: readonly MetricResult[] }
  | { status: 'error'; message: string }

type Headline = {
  key: string
  title: string
  label: string
  view: ProjectIssueView
  direction: MetricDirection
  tone?: 'warning' | 'negative'
  period?: string
}

const HEADLINES: readonly Headline[] = [
  {
    key: 'issues-open',
    title: 'Open',
    label: 'open Issues',
    view: 'open',
    direction: 'neutral',
  },
  {
    key: 'issues-in-progress',
    title: 'In progress',
    label: 'Issues in progress',
    view: 'in-progress',
    direction: 'neutral',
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
  },
]

/** The count of one metric as a number, or null when it is unavailable. */
export function metricCount(
  metrics: ProjectMetrics | undefined,
  key: string
): number | null {
  if (metrics?.status !== 'ok') return null
  const result = metrics.results.find((entry) => entry.key === key)
  if (!result || result.status !== 'ok') return null
  const value = Number(result.groups[0]?.value)
  return Number.isFinite(value) ? value : null
}

function headlineState(
  metrics: ProjectMetrics | undefined,
  headline: Headline
): ReturnType<typeof metricInsight> {
  if (!metrics)
    return { state: { kind: 'unavailable', reason: 'Not available' } }
  if (metrics.status === 'error')
    return {
      state: {
        kind: 'unavailable',
        reason: 'The numbers could not be loaded',
      } satisfies InsightState,
    }
  const result = metrics.results.find((entry) => entry.key === headline.key)
  if (!result)
    return { state: { kind: 'unavailable', reason: 'Not available' } }
  return metricInsight(result, {
    label: headline.label,
    direction: headline.direction,
  })
}

/** Open, In progress, Blocked, Overdue and Completed in 30 days; each links to the Issues list. */
export function HeadlineGrid({
  projectId,
  metrics,
  now,
}: {
  projectId: string
  metrics: ProjectMetrics | undefined
  now: number
}) {
  return (
    <InsightGrid aria-label="Headline numbers" className="gap-4">
      {HEADLINES.map((headline) => {
        const insight = headlineState(metrics, headline)
        const value = insight.value
        const count = metricCount(metrics, headline.key)
        const tone =
          headline.tone && count !== null && count > 0
            ? headline.tone
            : undefined
        return (
          <InsightTile
            key={headline.key}
            title={headline.title}
            size="compact"
            state={insight.state}
          >
            {value !== undefined ? (
              <Link
                href={projectIssuesHref(projectId, headline.view, now)}
                aria-label={`${headline.title}: ${value}, show Issues`}
                className="block min-h-11"
              >
                <InsightValue
                  value={value}
                  tone={tone}
                  change={insight.change}
                />
              </Link>
            ) : null}
          </InsightTile>
        )
      })}
    </InsightGrid>
  )
}
