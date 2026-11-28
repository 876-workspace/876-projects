/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type {
  Brief,
  BriefRevision,
  Execution,
  ExecutionReportSummary,
  PhaseNote,
  Run,
  Verification,
} from '@876/projects/contracts'
import { BriefDetailView } from './brief-detail-view'

afterEach(cleanup)

const brief: Brief = {
  object: 'projects.brief',
  id: 'impbrf_1',
  tenantId: 'ten_1',
  runId: 'imprun_1',
  phaseId: 'pphase_1',
  stepId: null,
  key: '05-one-brief',
  title: 'Phase 5: One Brief with revisions',
  kind: 'implementation',
  bodyMarkdown: 'Line 1\nNew requirement\nLine 3',
  objective: 'Keep one Brief per phase with revision history',
  currentRevision: 2,
  issuedAt: 1700000000,
  closedAt: null,
  authorExecutionId: null,
  authorUserId: 'usr_1',
  executionCount: 2,
  status: 'running',
  scopePaths: ['apps/api/**', 'src/features/**'],
  forbiddenPaths: ['apps/billing/**'],
  recommendedCapability: null,
  position: 0,
  size: 'medium',
  dataLevel: null,
  parentBriefId: null,
  parentSections: [],
  createdAt: 1700000000,
  updatedAt: 1700003600,
}

const run = {
  id: 'imprun_1',
  number: 5,
  title: 'Software understanding',
} as Run

const revisions: BriefRevision[] = [
  {
    object: 'projects.brief-revision',
    id: 'impbrfr_1',
    tenantId: 'ten_1',
    briefId: 'impbrf_1',
    revision: 1,
    title: 'Phase 5: One Brief',
    objective: 'Initial objective',
    bodyMarkdown: 'Line 1\nOld requirement\nLine 3',
    scopePaths: ['apps/api/**'],
    forbiddenPaths: [],
    snapshot: null,
    note: null,
    authorUserId: 'usr_1',
    authorExecutionId: null,
    createdAt: 1700000000,
  },
  {
    object: 'projects.brief-revision',
    id: 'impbrfr_2',
    tenantId: 'ten_1',
    briefId: 'impbrf_1',
    revision: 2,
    title: 'Phase 5: One Brief with revisions',
    objective: 'Keep one Brief per phase with revision history',
    bodyMarkdown: 'Line 1\nNew requirement\nLine 3',
    scopePaths: ['apps/api/**', 'src/features/**'],
    forbiddenPaths: ['apps/billing/**'],
    snapshot: null,
    note: 'Added Brief screen scope',
    authorUserId: 'usr_1',
    authorExecutionId: null,
    createdAt: 1700003600,
  },
]

const notes: PhaseNote[] = [
  {
    object: 'projects.phase-note',
    id: 'pnote_cont',
    tenantId: 'ten_1',
    phaseId: 'pphase_1',
    briefId: 'impbrf_1',
    briefRevisionId: 'impbrfr_1',
    briefRevision: 1,
    kind: 'continuation',
    bodyMarkdown: 'Done: schema. Left: screen.',
    issueId: null,
    authorExecutionId: 'agex_1',
    authorUserId: null,
    resolvedAt: null,
    sourceRef: null,
    createdAt: 1700002000,
  },
  {
    object: 'projects.phase-note',
    id: 'pnote_block',
    tenantId: 'ten_1',
    phaseId: 'pphase_1',
    briefId: 'impbrf_1',
    briefRevisionId: 'impbrfr_2',
    briefRevision: 2,
    kind: 'blocker',
    bodyMarkdown: 'Waiting on route approval.',
    issueId: null,
    authorExecutionId: 'agex_2',
    authorUserId: null,
    resolvedAt: null,
    sourceRef: null,
    createdAt: 1700004000,
  },
]

const executions = [
  {
    id: 'agex_1',
    briefId: 'impbrf_1',
    briefRevisionId: 'impbrfr_1',
    briefRevision: 1,
    role: 'implementer',
    status: 'failed',
    continuationNote: null,
    createdAt: 1700000500,
    updatedAt: 1700002000,
    harnessKey: 'codex',
    modelKey: 'gpt-5',
    modelName: 'GPT-5',
    harnessName: 'Codex',
    attributionResolution: 'resolved',
  },
  {
    id: 'agex_2',
    briefId: 'impbrf_1',
    briefRevisionId: 'impbrfr_2',
    briefRevision: 2,
    role: 'implementer',
    status: 'completed',
    continuationNote: 'Continue from migration.',
    createdAt: 1700003700,
    updatedAt: 1700005000,
    harnessKey: 'claude-code',
    modelKey: 'claude-sonnet-4',
    modelName: 'Claude Sonnet 4',
    harnessName: 'Claude Code',
    attributionResolution: 'resolved',
  },
] as unknown as Execution[]

const reports = [
  {
    id: 'exrep_1',
    executionId: 'agex_1',
    title: 'Recovery report (synthetic)',
    kind: 'recovery',
    status: 'partial',
    result: 'failed',
    summary: 'Worker exited without reporting.',
  },
  {
    id: 'exrep_2',
    executionId: 'agex_2',
    title: 'Phase 5 report',
    kind: 'implementation',
    status: 'final',
    result: 'completed',
    summary: 'All seven items shipped.',
  },
] as unknown as ExecutionReportSummary[]

const checks = [
  {
    id: 'ver_1',
    name: 'pnpm check:database',
    status: 'passed',
    summary: 'ok',
  },
] as unknown as Verification[]

describe('BriefDetailView', () => {
  it('renders overview, revision history and diff, notes, attempts, and reports', () => {
    render(
      <BriefDetailView
        brief={brief}
        run={run}
        revisions={revisions}
        notes={notes}
        executions={executions}
        reports={reports}
        checks={checks}
      />
    )

    expect(screen.getByText('Key: 05-one-brief')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Software understanding · attempt 5' })
    ).toHaveAttribute('href', '/runs/imprun_1')

    const history = screen.getByRole('list', { name: 'Revision history' })
    expect(within(history).getByText('— Added Brief screen scope')).toBeInTheDocument()
    expect(within(history).getByText(/Attempt #1/)).toBeInTheDocument()
    expect(within(history).getByText(/Attempt #2/)).toBeInTheDocument()

    const diffPre = screen.getByLabelText('Revision body diff')
    expect(diffPre).toHaveTextContent('- Old requirement')
    expect(diffPre).toHaveTextContent('+ New requirement')
    expect(screen.getByText('+src/features/**')).toBeInTheDocument()

    // Changing comparison selects to same revision clears the diff box
    fireEvent.change(screen.getByLabelText('From revision'), {
      target: { value: '2' },
    })
    expect(
      screen.getByText('Select two different revisions to compare.')
    ).toBeInTheDocument()

    // Notes section shows continuation & unresolved blocker
    const notesList = screen.getByRole('list', { name: 'Brief notes' })
    expect(within(notesList).getByText('Continuation')).toBeInTheDocument()
    expect(within(notesList).getByText('Blocker')).toBeInTheDocument()
    expect(within(notesList).getByText('Unresolved')).toBeInTheDocument()

    // Attempts & reports show pinned revisions and synthetic recovery label
    const attemptsList = screen.getByRole('list', { name: 'Brief attempts' })
    expect(within(attemptsList).getByText('Attempt #1')).toBeInTheDocument()
    expect(within(attemptsList).getByText('Attempt #2')).toBeInTheDocument()
    expect(within(attemptsList).getByText(/recovery \(synthetic\)/)).toBeInTheDocument()
    expect(
      within(attemptsList).getByRole('link', { name: 'Phase 5 report' })
    ).toHaveAttribute('href', '/reports/runs/exrep_2')
    expect(screen.getByText('pnpm check:database')).toBeInTheDocument()
  })

  it('shows section load errors instead of "No ... recorded." when fetches fail (Item 12)', () => {
    render(
      <BriefDetailView
        brief={brief}
        run={null}
        revisions={[]}
        notes={[]}
        executions={[]}
        reports={[]}
        checks={[]}
        sectionErrors={{
          revisions: 'Revision history could not be loaded.',
          notes: 'Notes could not be loaded.',
          executions: 'Attempts could not be loaded.',
          reports: 'Reports of Run imprun_1 could not be loaded.',
          checks: 'Checks of Run imprun_1 could not be loaded.',
        }}
      />
    )

    expect(screen.getByText('Revision history could not be loaded.')).toBeInTheDocument()
    expect(screen.getByText('Notes could not be loaded.')).toBeInTheDocument()
    expect(screen.getByText('Attempts could not be loaded.')).toBeInTheDocument()
    expect(screen.getByText('Reports of Run imprun_1 could not be loaded.')).toBeInTheDocument()
    expect(screen.getByText('Checks of Run imprun_1 could not be loaded.')).toBeInTheDocument()
    expect(screen.queryByText('No revisions recorded.')).not.toBeInTheDocument()
    expect(screen.queryByText('No notes recorded.')).not.toBeInTheDocument()
    expect(screen.queryByText('No attempts recorded.')).not.toBeInTheDocument()
  })
})
