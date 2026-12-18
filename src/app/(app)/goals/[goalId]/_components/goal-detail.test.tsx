import type {
  GoalDetail,
  GoalEvent,
  GoalPlanning,
  GoalIssueSummary,
  GoalSummary,
} from '@876/projects/contracts'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Goal } from '@876/projects/contracts'
import type { MetricResult } from '@876/projects/metrics'
import type { HeadlineMetrics } from '@/features/projects/headline-metrics'

import { GoalDetailView } from './goal-detail.js'
import {
  goalIssuesHref,
  goalMetricQuery,
  targetStatus,
} from './goal-insights.js'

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
const issues: GoalIssueSummary[] = []
const planning: GoalPlanning = {
  object: 'projects.goal-planning',
  goalId: 'goal-1',
  sections: [],
  exitCriteria: [],
  dependencies: [],
  hasMore: { sections: false, exitCriteria: false, dependencies: false },
}

describe('GoalDetailView', () => {
  it('renders the title, key breadcrumb and description', () => {
    render(
      <GoalDetailView
        {...insightProps}
        goal={goal}
        projectName="Acme"
        projectKey="ACME"
        summary={summary}
        issues={issues}
        planning={planning}
        events={events}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{ 'user-1': 'Alex' }}
      />
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Launch readiness' })
    ).toBeInTheDocument()
    expect(screen.getByText(/M1/)).toBeInTheDocument()
    expect(screen.getByText('Everything needed to ship.')).toBeInTheDocument()
  })

  it('renders the goal summary below the title when present', () => {
    render(
      <GoalDetailView
        {...insightProps}
        goal={{
          ...goal,
          summary: 'All launch blockers resolved and verified.',
        }}
        projectName="Acme"
        projectKey="ACME"
        summary={summary}
        issues={issues}
        planning={planning}
        events={events}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{ 'user-1': 'Alex' }}
      />
    )

    expect(
      screen.getByText('All launch blockers resolved and verified.')
    ).toBeInTheDocument()
  })

  it('renders progress from the summary with an accessible progressbar', () => {
    const { container } = render(
      <GoalDetailView
        {...insightProps}
        goal={goal}
        projectName="Acme"
        projectKey="ACME"
        summary={summary}
        issues={issues}
        planning={planning}
        events={events}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{}}
      />
    )

    expect(screen.getByText('1 of 4 done')).toBeInTheDocument()
    const bar = screen.getByRole('meter', { name: 'Goal progress' })
    expect(bar).toHaveAttribute('aria-valuenow', '25')
    expect(
      container.querySelector('[data-slot="insight-progress"]')
    ).not.toBeNull()
  })

  it('renders activity events with actor labels and transitions', () => {
    render(
      <GoalDetailView
        {...insightProps}
        goal={goal}
        projectName="Acme"
        projectKey="ACME"
        summary={summary}
        issues={issues}
        planning={planning}
        events={events}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{ 'user-1': 'Alex' }}
      />
    )

    expect(screen.getAllByText('Alex')).toHaveLength(2)
    expect(screen.getByText('status changed')).toBeInTheDocument()
    expect(screen.getByText(/open → completed/)).toBeInTheDocument()
  })

  it('links child Goals and shows their progress alongside the rollup', () => {
    render(
      <GoalDetailView
        {...insightProps}
        goal={goal}
        projectName="Acme"
        projectKey="ACME"
        summary={{
          ...summary,
          childGoals: [
            {
              id: 'goal-child',
              key: 'child',
              name: 'Billing readiness',
              status: 'open',
              progress: {
                issueCount: 2,
                completedIssueCount: 1,
                progressPercent: 50,
              },
            },
          ],
        }}
        issues={issues}
        planning={planning}
        events={[]}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{}}
      />
    )

    expect(
      screen.getByRole('link', { name: 'Billing readiness' })
    ).toHaveAttribute('href', '/goals/goal-child')
    expect(screen.getByText('1 of 2 issues complete · 50%')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Completed Issues' })
    ).toHaveAttribute(
      'href',
      goalIssuesHref(goal, 'completed', NOW, ['goal-child'])
    )
    expect(screen.getByText('1 of 4 done')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Issues (2)' })
    ).toBeInTheDocument()
  })

  it('renders an empty activity state and the details rail', () => {
    render(
      <GoalDetailView
        {...insightProps}
        goal={{ ...goal, ownerUserId: null }}
        projectName="Acme"
        projectKey="ACME"
        summary={null}
        issues={issues}
        planning={planning}
        events={[]}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{}}
      />
    )

    expect(screen.getByText('No activity yet.')).toBeInTheDocument()
    expect(screen.getByText('Progress unavailable')).toBeInTheDocument()
    const rail = screen.getByRole('region', { name: 'Goal details' })
    expect(rail).toHaveTextContent('Unassigned')
  })

  it('labels the goal as a goal', () => {
    render(
      <GoalDetailView
        {...insightProps}
        goal={goal}
        projectName="Acme"
        projectKey="ACME"
        summary={summary}
        issues={issues}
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
        issues={issues}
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
      expect.stringContaining('/issues?project=project-1')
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

  it('collapses zero groups', () => {
    renderView({ goal: { ...goal, targetDate: null } })

    expect(screen.getByText('No scope change')).toBeInTheDocument()
    expect(screen.getByText('No target date')).toBeInTheDocument()
    expect(screen.getByText('Nothing needs attention.')).toBeInTheDocument()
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

describe('GoalDetailView next Issue suggestions', () => {
  it('shows the tile with the Goal suggestions', () => {
    render(
      <GoalDetailView
        {...insightProps}
        nextIssues={{
          status: 'ok',
          cycles: [],
          suggestions: [
            {
              issue: {
                id: 'iss_1',
                identifier: 'ACME-1',
                title: 'Add the schema',
                priority: 'high',
                projectKey: 'ACME',
              },
              unblocks: 5,
              chain: ['ACME-2'],
              reason: 'Unblocks 5 Issues: ACME-2 and 4 more',
            },
          ],
        }}
        goal={goal}
        projectName="Acme"
        projectKey="ACME"
        summary={summary}
        issues={issues}
        planning={planning}
        events={events}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{}}
      />
    )

    const tile = screen.getByRole('region', { name: 'Unblocks the most work' })
    expect(within(tile).getByRole('link')).toHaveAttribute(
      'href',
      '/issues/ACME-1'
    )
    expect(within(tile).getByText('Unblocks 5')).toBeVisible()
  })
})
