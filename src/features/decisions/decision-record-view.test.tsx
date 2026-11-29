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
  bodyMarkdown: 'Queue all writes.',
  consequencesMarkdown: '',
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

  it('shows Git read-only notice naming the file and supports glossary hover/tap in decision text', () => {
    const gitDecision = {
      ...decision,
      displayId: 'ADR-0001',
      category: 'architecture',
      provenance: 'git',
      sourceRef: '.agents/adr/0001-use-queues.md',
      knowledgeSource: {
        id: 'ksrc_1',
        repositoryId: 'repo_1',
        path: '.agents/adr/0001-use-queues.md',
        state: 'current',
        commit: 'abc1234',
      },
      bodyMarkdown: 'Queue every Invoice write through the ledger.',
      alternatives: [{ option: 'Direct SQL', reason: 'Bypasses Invoice checks.' }],
    } as unknown as Decision

    render(
      <DecisionRecordView
        projectId="prj_1"
        decision={gitDecision}
        references={references}
        history={history}
        impact={emptyImpact}
        glossaryTerms={[
          {
            id: 'glos_1',
            term: 'Invoice',
            definition: 'A request for payment issued to a customer.',
            context: '',
            avoid: ['bill'],
            projectId: 'prj_1',
            status: 'agreed',
            source: 'git',
            sourcePath: 'GLOSSARY.md',
            sourceState: 'current',
          },
        ]}
      />
    )

    expect(screen.getAllByText('.agents/adr/0001-use-queues.md').length).toBeGreaterThan(0)
    expect(screen.getByText(/Read-only in Projects/)).toBeVisible()
    expect(screen.getByText('architecture')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Considered options' })).toBeVisible()
    expect(screen.getAllByRole('button', { name: 'Invoice' }).length).toBeGreaterThan(0)
  })

  it('lists dependent rules, settings, setting defaults, docs pages and bound tests', () => {
    view({
      ...emptyImpact,
      dependents: [
        {
          type: 'statement',
          id: 'swst_1',
          label: 'Apply late fee',
          status: 'needs review',
          href: '/projects/prj_1/software/late-fees?tab=rules#rule-swst_1',
        },
        {
          type: 'setting',
          id: 'swset_1',
          label: 'Grace period',
          status: 'needs review',
          href: '/projects/prj_1/software/late-fees?tab=settings#setting-swset_1',
        },
        {
          type: 'setting-default',
          id: 'swset_1',
          label: 'Grace period',
          status: 'needs review',
          href: '/projects/prj_1/software/late-fees?tab=settings#setting-swset_1',
        },
        {
          type: 'doc',
          id: 'doc_1',
          label: 'Billing rules',
          status: 'needs review',
          href: '/projects/prj_1/docs/billing/rules',
        },
        {
          type: 'test',
          id: 'link_1',
          label: 'tests/late-fee.test.ts',
          status: 'needs review',
          href: '/projects/prj_1/software/late-fees?tab=rules#rule-swst_1',
        },
      ],
    })
    expect(screen.getByRole('link', { name: 'Apply late fee' })).toHaveAttribute(
      'href',
      '/projects/prj_1/software/late-fees?tab=rules#rule-swst_1'
    )
    expect(screen.getAllByRole('link', { name: 'Grace period' })).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Billing rules' })).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/billing/rules'
    )
    expect(
      screen.getByRole('link', { name: 'tests/late-fee.test.ts' })
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/software/late-fees?tab=rules#rule-swst_1'
    )
    expect(screen.getByText(/Setting default/)).toBeVisible()
  })
})
