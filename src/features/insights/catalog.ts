import {
  INSIGHT_SPECS,
  type DashboardTile,
  type InsightKey,
  type InsightSpec,
} from '@876/projects/contracts'
import type { MetricRequest, MetricResult } from '@876/projects/metrics'

import { DEFAULT_PERIOD, type TileData } from './data'
import * as tiles from './renderers'

export type InsightDefinition = InsightSpec & {
  /** The metrics a tile reads, in the order `render` expects the results. */
  requests: (tile: Pick<DashboardTile, 'period'>) => MetricRequest[]
  /** Where a list tile reads from; metric tiles leave it out. */
  source?: 'assigned-work' | 'upcoming-events' | 'next-issues'
  render: tiles.InsightRenderer
  /** Example data for the catalog preview. */
  sample: TileData
}

type Behaviour = Pick<
  InsightDefinition,
  'requests' | 'source' | 'render' | 'sample'
>

const periodWindow = (tile: Pick<DashboardTile, 'period'>) => ({
  kind: 'period' as const,
  period: tile.period ?? DEFAULT_PERIOD,
})

function example(
  value: number,
  unit: 'count' | 'percent' | 'duration' = 'count'
): MetricResult {
  const window = { kind: 'as-of' as const, asOf: 0, timezone: 'UTC' }
  return {
    object: 'metric-result',
    status: 'ok',
    key: 'example',
    unit,
    temporal: 'snapshot',
    window,
    comparisonWindow: null,
    granularity: null,
    groups: [
      {
        currency: null,
        value: String(value),
        previous: null,
        series: null,
        breakdown: null,
      },
    ],
    computedAt: 0,
    dataAsOf: 0,
  }
}

const sampleMetrics = (...results: MetricResult[]): TileData => ({
  kind: 'metrics',
  results,
})

const snapshot = (
  key: string,
  render: tiles.InsightRenderer,
  value: number
): Behaviour => ({
  requests: () => [{ key }],
  render,
  sample: sampleMetrics(example(value)),
})

const flow = (
  key: string,
  render: tiles.InsightRenderer,
  sample: MetricResult,
  extra: Partial<MetricRequest> = {}
): Behaviour => ({
  requests: (tile) => [{ key, window: periodWindow(tile), ...extra }],
  render,
  sample: sampleMetrics(sample),
})

const sampleList = (title: string, meta: string): TileData => ({
  kind: 'list',
  rows: [{ key: 'example', href: '#', title, meta }],
})

const BEHAVIOUR: Record<InsightKey, Behaviour> = {
  'open-issues': snapshot('issues-open', tiles.openIssuesTile, 24),
  'in-progress-issues': snapshot('issues-in-progress', tiles.inProgressTile, 6),
  'blocked-issues': snapshot('issues-blocked', tiles.blockedTile, 2),
  'overdue-issues': snapshot('issues-overdue', tiles.overdueTile, 3),
  'due-soon-issues': snapshot('issues-due-soon', tiles.dueSoonTile, 5),
  'completed-issues': flow(
    'issues-completed',
    tiles.completedTile,
    example(18),
    { compare: 'previous-period' }
  ),
  'cycle-time': flow(
    'issue-cycle-time',
    tiles.cycleTimeTile,
    example(259_200, 'duration')
  ),
  'lead-time': flow(
    'issue-lead-time',
    tiles.leadTimeTile,
    example(604_800, 'duration')
  ),
  'reopen-rate': flow(
    'issue-reopen-rate',
    tiles.reopenRateTile,
    example(450, 'percent')
  ),
  'project-progress': {
    requests: () => [{ key: 'project-completion' }, { key: 'project-scope' }],
    render: tiles.projectProgressTile,
    sample: sampleMetrics(example(6000, 'percent'), example(40)),
  },
  'scope-change': {
    requests: (tile) => [
      { key: 'scope-added', window: periodWindow(tile) },
      { key: 'scope-removed', window: periodWindow(tile) },
    ],
    render: tiles.scopeChangeTile,
    sample: sampleMetrics(example(7), example(2)),
  },
  'projects-at-risk': snapshot(
    'projects-at-risk',
    tiles.projectsAtRiskTile,
    1
  ),
  'running-agents': snapshot('executions-running', tiles.runningAgentsTile, 4),
  'failed-executions': flow(
    'executions-failed',
    tiles.failedExecutionsTile,
    example(2)
  ),
  'confirmed-workers': snapshot(
    'workers-confirmed-running',
    tiles.confirmedWorkersTile,
    3
  ),
  'queued-requests': snapshot(
    'executions-queued',
    tiles.queuedRequestsTile,
    2
  ),
  'agent-success-rate': flow(
    'execution-success-rate',
    tiles.agentSuccessRateTile,
    example(9000, 'percent')
  ),
  'free-worker-slots': snapshot(
    'worker-slots-free',
    tiles.freeWorkerSlotsTile,
    2
  ),
  'quota-remaining': {
    requests: () => [{ key: 'quota-remaining' }],
    render: tiles.quotaRemainingTile,
    sample: sampleMetrics(example(6500, 'percent')),
  },
  'ai-usage': {
    requests: () => [],
    render: tiles.aiUsageTile,
    sample: { kind: 'state', state: { kind: 'ready' } },
  },
  'assigned-work': {
    requests: () => [],
    source: 'assigned-work',
    render: tiles.assignedWorkTile,
    sample: sampleList('WEB-12 Update the sign-in page', 'In progress'),
  },
  'next-issues': {
    requests: () => [],
    source: 'next-issues',
    render: tiles.nextIssuesTile,
    sample: {
      kind: 'next-issues',
      state: {
        status: 'ok',
        cycles: [],
        suggestions: [
          {
            issue: {
              id: 'example',
              identifier: 'WEB-7',
              title: 'Agree the data model',
              priority: 'high',
              projectKey: 'WEB',
            },
            unblocks: 4,
            chain: [],
            reason: 'Four open Issues wait on it.',
          },
        ],
      },
    },
  },
  'upcoming-events': {
    requests: () => [],
    source: 'upcoming-events',
    render: tiles.upcomingEventsTile,
    sample: sampleList('Planning review', 'Monday 10:00'),
  },
}

export const INSIGHT_CATALOG: readonly InsightDefinition[] = INSIGHT_SPECS.map(
  (spec) => ({ ...spec, ...BEHAVIOUR[spec.key] })
)

export function insightDefinition(key: string): InsightDefinition | undefined {
  return INSIGHT_CATALOG.find((definition) => definition.key === key)
}
