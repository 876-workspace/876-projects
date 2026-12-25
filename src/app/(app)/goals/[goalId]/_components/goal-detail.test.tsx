import type {
  GoalDetail,
  GoalEvent,
  GoalPlanning,
  GoalSummary,
} from '@876/projects/contracts'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Goal } from '@876/projects/contracts'
import type { MetricResult } from '@876/projects/metrics'
import type { HeadlineMetrics } from '@/features/projects/headline-metrics'

import { issuesHref } from '@/features/projects/issues/issue-links'
import { GoalDetailView } from './goal-detail.js'
import { goalMetricQuery, targetStatus } from './goal-insights.js'

const NOW = 1728950400

function count(key: string, value: string, previous?: string): MetricResult {
  return {
    object: 'metric-result',
    status: 'ok',
    key,
    unit: 'count',
    comparisonWindow: previous
      ? { kind: 'period', period: 'last-30-days' }
      : null,
    groups: [{ value, previous: previous ?? null, currency: null }],
  } as unknown as MetricResult
}

function metricsOf(values: Record<string, string> = {}): HeadlineMetrics {
  const byKey: Record<string, MetricResult> = {}
  for (const { key } of goalMetricQuery('goal-1').metrics)
    byKey[key] = count(
      key,
      values[key] ?? '0',
      key === 'issues-completed' ? '2' : undefined
    )
  return { byKey, error: null }
}

const insightProps = {
  metrics: metricsOf(),
  childGoalRecords: [] as readonly Goal[],
  now: NOW,
}

const goal: GoalDetail = {
  object: 'projects.goal',
  id: 'goal-1',
  tenantId: 'tenant-1',
  projectId: 'project-1',
  parentGoalId: null,
  key: 'M1',
  name: 'Launch readiness',
  description: 'Everything needed to ship.',
  status: 'open',
  startDate: 1728518400,
  targetDate: 1729200000,
  completedAt: null,
  position: 1,
  createdAt: 1728518400,
  updatedAt: 1728604800,
  ownerUserId: 'user-1',
}

const summary: GoalSummary = {
  object: 'projects.goal-summary',
  goalId: 'goal-1',
  parentGoalId: null,
  childGoals: [],
  issueCount: 4,
  completedIssueCount: 1,
  progressPercent: 25,
}

const events: GoalEvent[] = [
  {
    object: 'projects.goal-event',
    id: 'event-1',
    goalId: 'goal-1',
    actorUserId: 'user-1',
    type: 'status-changed',
    fromValue: 'open',
    toValue: 'completed',
    createdAt: 1728604800,
  },
]
const planning: GoalPlanning = {
  object: 'projects.goal-planning',
  goalId: 'goal-1',
  sections: [],
  exitCriteria: [],
  dependencies: [],
  hasMore: { sections: false, exitCriteria: false, dependencies: false },
}

describe('GoalDetailView', () => {
  it('labels the goal as a goal', () => {
    render(
      <GoalDetailView
        {...insightProps}
        goal={goal}
        projectName="Acme"
        projectKey="ACME"
        summary={summary}
        planning={planning}
        events={events}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{}}
      />
    )

    expect(
      screen.getByRole('meter', { name: 'Goal progress' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('region', { name: 'Goal details' })
    ).toBeInTheDocument()
  })

  function renderView(
    overrides: Partial<Parameters<typeof GoalDetailView>[0]> = {}
  ) {
    return render(
      <GoalDetailView
        {...insightProps}
        goal={goal}
        projectName="Acme"
        projectKey="ACME"
        summary={summary}
        planning={planning}
        events={[]}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{}}
        {...overrides}
      />
    )
  }

  it('shows headline tiles, scope change and needs attention', () => {
    renderView({
      metrics: metricsOf({
        'issues-open': '3',
        'issues-blocked': '1',
        'issues-overdue': '2',
        'issues-completed': '4',
        'scope-added': '5',
        'scope-removed': '1',
      }),
      childGoalRecords: [
        { ...goal, id: 'goal-child', name: 'Billing readiness' },
      ],
      now: goal.targetDate! + 3 * 86_400,
    })

    expect(
      screen.getByRole('link', { name: 'Open: 3, show Issues' })
    ).toHaveAttribute(
      'href',
      issuesHref('active', {
        conditions: [{ field: 'goal', operator: 'has-any', value: [goal.id] }],
      })
    )
    expect(screen.getByText(/\+100% vs last 30 days/)).toBeInTheDocument()
    expect(screen.getByText('5 added')).toBeInTheDocument()
    expect(screen.getByText('1 removed')).toBeInTheDocument()
    const attention = screen.getByRole('region', { name: 'Needs attention' })
    expect(attention).toHaveTextContent('1 blocked Issue')
    expect(attention).toHaveTextContent('2 overdue Issues')
    expect(attention).toHaveTextContent('Billing readiness is at risk')
    expect(screen.getAllByText('3 days late')).toHaveLength(2)
  })

  it('keeps the page when the metric batch fails and never shows zero', () => {
    renderView({
      metrics: { byKey: {}, error: 'Metrics could not be loaded' },
      childGoalRecords: null,
    })

    const open = screen.getByRole('region', { name: 'Open' })
    expect(within(open).getByRole('status')).toHaveTextContent('Unavailable')
    expect(open).not.toHaveTextContent('Metrics could not be loaded')
    expect(within(open).queryByText('0')).not.toBeInTheDocument()
    const attention = screen.getByRole('region', { name: 'Needs attention' })
    expect(attention).toHaveTextContent('Could not check')
    expect(attention).not.toHaveTextContent('Nothing needs attention.')
  })

  it('words the days to the target date with a tone', () => {
    expect(targetStatus(NOW + 20 * 86_400, NOW)).toEqual({
      text: '20 days left',
      tone: undefined,
    })
    expect(targetStatus(NOW + 86_400, NOW)).toEqual({
      text: '1 day left',
      tone: 'warning',
    })
    expect(targetStatus(NOW - 2 * 86_400, NOW)).toEqual({
      text: '2 days late',
      tone: 'negative',
    })
  })
})
