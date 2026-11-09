/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type {
  Decision,
  DecisionHistory,
  DecisionImpact,
  DecisionReferences,
} from '@876/projects/contracts'
import { DecisionRecordView } from './decision-record-view'

const decision = {
  id: 'dec_1',
  title: 'Use queues',
  status: 'accepted',
  displayId: 'D08',
  decisionMarkdown: 'Queue all writes.',
  rationaleMarkdown: '',
  contextMarkdown: '',
  consequencesMarkdown: '',
  verificationMarkdown: '',
  alternatives: [],
  decidedAt: 1700000000,
  decidedByUserId: 'usr_1',
  decidedByExecutionId: null,
  provenance: 'imported',
  sourceRef: 'plan.md#D08',
} as unknown as Decision

const emptyImpact = {
  decisionId: 'dec_1',
  docs: [],
  briefs: [],
  issues: [],
  goals: [],
  plans: [],
  phases: [],
  softwareEntities: [],
  codePaths: [],
  pullRequests: [],
  conflicts: [],
} as DecisionImpact

const history = {
  revisions: [
    { id: 'r1', revision: 1, createdAt: 1700000000, note: null },
    { id: 'r2', revision: 2, createdAt: 1700000100, note: 'Clarified' },
  ],
  supersedes: [],
  supersededBy: null,
} as unknown as DecisionHistory

const references = {
  references: [
    {
      id: 'ref_1',
      targetType: 'code-path',
      targetId: 'src/queue.ts',
      relation: 'governs',
    },
  ],
  referencedBy: [],
} as unknown as DecisionReferences

afterEach(cleanup)

function view(impact = emptyImpact) {
  return render(
    <DecisionRecordView
      projectId="prj_1"
      decision={decision}
      references={references}
      history={history}
      impact={impact}
    />
  )
}

describe('DecisionRecordView', () => {
  it('shows present sections and hides empty ones', () => {
    view()
    expect(screen.getByText('Imported from plan.md#D08')).toBeVisible()
    expect(screen.getByText('Queue all writes.')).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Rationale' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Alternatives' })).toBeNull()
    expect(screen.getByText('src/queue.ts').tagName).toBe('CODE')
    expect(screen.getByText(/repository path/)).toBeVisible()
    const items = screen.getAllByText(/^Revision/)
    expect(items[0]).toHaveTextContent('Revision 2')
  })

  it('shows the exact empty impact text', () => {
    view()
    expect(screen.getByText('Nothing links to D08 yet.')).toBeVisible()
  })

  it('groups impact by type', () => {
    view({
      ...emptyImpact,
      issues: [
        {
          type: 'issue',
          id: 'iss_1',
          label: 'PRJ-1',
          status: 'open',
          relation: 'governs',
        },
      ],
    })
    expect(screen.queryByText('Nothing links to D08 yet.')).toBeNull()
    expect(screen.getByText('Issues')).toBeVisible()
    expect(screen.getByText(/PRJ-1/)).toBeVisible()
  })
})
