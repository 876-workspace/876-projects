/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ProjectPlanTabView,
  toPlanFriendlyState,
} from './project-plan-tab-view.js'
import type { Plan } from '@876/projects/contracts'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

const MOCK_PLAN: Plan = {
  object: 'projects.plan',
  id: 'pln_1',
  projectId: 'prj_1',
  title: 'Architecture Blueprint',
  kind: 'project',
  status: 'active',
  summary: 'Core project execution architecture',
  format: 'markdown',
  webUrl: '/projects/prj_1/plans/pln_1',
  updatedAt: 1700000000,
  currentRevision: 2,
  page: {
    object: 'projects.plan-page',
    id: 'page_1',
    tenantId: 'org_1',
    projectId: 'prj_1',
    slug: 'blueprint',
    title: 'Architecture Blueprint',
    currentRevisionId: 'rev_2',
    authorUserId: 'usr_1',
    authorExecutionId: null,
    body: '## Markdown body',
    content: null,
    contentFormat: 'markdown',
    revisionCount: 2,
    createdAt: 1700000000,
    updatedAt: 1700000000,
    issueId: null,
    runId: null,
    kind: 'plan',
    planStatus: 'active' as const,
    planSourceRef: null,
    planSummary: 'Core architecture',
  },
  associations: [
    {
      targetType: 'project',
      targetId: 'prj_1',
      relation: 'primary_plan',
    },
  ],
  pinnedRuns: [],
}

describe('ProjectPlanTabView', () => {
  afterEach(cleanup)

  it('maps plan statuses to friendly states', () => {
    expect(toPlanFriendlyState('active')).toBe('Current')
    expect(toPlanFriendlyState('draft')).toBe('Draft')
    expect(toPlanFriendlyState('superseded')).toBe('Superseded')
    expect(toPlanFriendlyState('completed')).toBe('Archived')
  })

  it('renders primary plan, lineage history, and supporting plans', () => {
    const supporting = {
      ...MOCK_PLAN,
      id: 'pln_2',
      title: 'Database Schema Plan',
      status: 'draft' as const,
      associations: [
        {
          targetType: 'project' as const,
          targetId: 'prj_1',
          relation: 'reference' as const,
        },
      ],
    }

    render(
      <ProjectPlanTabView
        projectId="prj_1"
        primaryPlan={{
          plan: MOCK_PLAN,
          lineage: [
            {
              id: 'lin_1',
              successorId: 'pln_1',
              predecessorIds: ['pln_0'],
              reason: 'Replaces obsolete design',
              createdAt: 1700000000,
            },
          ],
        }}
        supportingPlans={[supporting]}
        issuePlans={[]}
        allCandidates={[]}
        canEdit={true}
      />
    )

    expect(screen.getByText('Primary Project Plan')).toBeInTheDocument()
    expect(screen.getByText('Architecture Blueprint')).toBeInTheDocument()
    expect(screen.getByText('Current')).toBeInTheDocument()
    expect(screen.getByText('Database Schema Plan')).toBeInTheDocument()
    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(screen.getByText(/Replaces 1 previous plan/)).toBeInTheDocument()
  })
})
