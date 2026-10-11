import type {
  MilestoneDetail,
  MilestoneEvent,
  MilestonePlanning,
  PhaseIssueSummary,
  MilestoneSummary,
} from '@876/projects/contracts'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { PhaseDetailView } from './phase-detail'

const phase: MilestoneDetail = {
  object: 'projects.milestone',
  id: 'phase-1',
  tenantId: 'tenant-1',
  projectId: 'project-1',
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

const summary: MilestoneSummary = {
  object: 'projects.milestone-summary',
  milestoneId: 'phase-1',
  issueCount: 4,
  completedIssueCount: 1,
  progressPercent: 25,
}

const events: MilestoneEvent[] = [
  {
    object: 'projects.milestone-event',
    id: 'event-1',
    milestoneId: 'phase-1',
    actorUserId: 'user-1',
    type: 'status-changed',
    fromValue: 'open',
    toValue: 'completed',
    createdAt: 1728604800,
  },
]
const issues: PhaseIssueSummary[] = []
const planning: MilestonePlanning = {
  object: 'projects.milestone-planning',
  milestoneId: 'phase-1',
  sections: [],
  exitCriteria: [],
  dependencies: [],
  hasMore: { sections: false, exitCriteria: false, dependencies: false },
}

describe('PhaseDetailView', () => {
  it('renders the title, key breadcrumb and description', () => {
    render(
      <PhaseDetailView
        phase={phase}
        projectName="Acme"
        projectKey="ACME"
        summary={summary}
        issues={issues}
        planning={planning}
        events={events}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{ 'user-1': 'Raheem' }}
      />
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Launch readiness' })
    ).toBeInTheDocument()
    expect(screen.getByText(/M1/)).toBeInTheDocument()
    expect(screen.getByText('Everything needed to ship.')).toBeInTheDocument()
  })

  it('renders progress from the summary with an accessible progressbar', () => {
    render(
      <PhaseDetailView
        phase={phase}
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

    expect(screen.getByText('1 of 4 issues complete')).toBeInTheDocument()
    const bar = screen.getByRole('progressbar', { name: 'Phase progress' })
    expect(bar).toHaveAttribute('aria-valuenow', '25')
  })

  it('renders activity events with actor labels and transitions', () => {
    render(
      <PhaseDetailView
        phase={phase}
        projectName="Acme"
        projectKey="ACME"
        summary={summary}
        issues={issues}
        planning={planning}
        events={events}
        fields={[]}
        fieldValues={[]}
        ownerLabels={{ 'user-1': 'Raheem' }}
      />
    )

    expect(screen.getAllByText('Raheem')).toHaveLength(2)
    expect(screen.getByText('status changed')).toBeInTheDocument()
    expect(screen.getByText(/open → completed/)).toBeInTheDocument()
  })

  it('renders an empty activity state and the details rail', () => {
    render(
      <PhaseDetailView
        phase={{ ...phase, ownerUserId: null }}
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
    const rail = screen.getByRole('region', { name: 'Phase details' })
    expect(rail).toHaveTextContent('Unassigned')
  })
})
