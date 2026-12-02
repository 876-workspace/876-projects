import type {
  GoalDetail,
  GoalEvent,
  GoalPlanning,
  GoalIssueSummary,
  GoalSummary,
} from '@876/projects/contracts'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { GoalDetailView } from './goal-detail.js'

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

    expect(screen.getByText('1 of 4 issues complete · 25%')).toBeInTheDocument()
    const bar = screen.getByRole('progressbar', { name: 'Goal progress' })
    expect(bar).toHaveAttribute('aria-valuenow', '25')
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()
  })

  it('renders activity events with actor labels and transitions', () => {
    render(
      <GoalDetailView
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
    expect(screen.getByText('1 of 4 issues complete · 25%')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Issues (2)' })
    ).toBeInTheDocument()
  })

  it('renders an empty activity state and the details rail', () => {
    render(
      <GoalDetailView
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
      screen.getByRole('progressbar', { name: 'Goal progress' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('region', { name: 'Goal details' })
    ).toBeInTheDocument()
  })
})
