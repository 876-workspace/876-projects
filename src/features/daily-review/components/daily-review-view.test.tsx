import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_DAY_DAILY_REVIEW_FIXTURE,
  FULL_DAY_DAILY_REVIEW_FIXTURE,
} from '../daily-review-fixture'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  markChangeReviewed: vi.fn(),
  markChangeSurprised: vi.fn(),
  deferQuestion: vi.fn(),
  stopGeneratingPageKind: vi.fn(),
  updateStatement: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

vi.mock('@/lib/client', () => ({
  client: {
    dailyReview: {
      markChangeReviewed: mocks.markChangeReviewed,
      markChangeSurprised: mocks.markChangeSurprised,
      deferQuestion: mocks.deferQuestion,
      stopGeneratingPageKind: mocks.stopGeneratingPageKind,
    },
    software: {
      updateStatement: mocks.updateStatement,
    },
  },
}))

import { DailyReviewView } from './daily-review-view'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markChangeReviewed.mockResolvedValue({ data: { id: 'bchg_1' }, error: null })
  mocks.markChangeSurprised.mockResolvedValue({
    data: {
      object: 'projects.behaviour-change-surprise',
      change: { id: 'bchg_1', surprised: true },
      issue: { id: 'iss_99', identifier: 'INV-99', title: 'Unexpected change' },
      statement: { id: 'swst_grace', intent: 'undecided' },
    },
    error: null,
  })
  mocks.deferQuestion.mockResolvedValue({
    data: { object: 'projects.daily-review-deferred', statementId: 'swst_q1' },
    error: null,
  })
  mocks.stopGeneratingPageKind.mockResolvedValue({
    data: {
      object: 'projects.docs-stopped-kinds',
      projectId: 'prj_inv',
      kind: 'component',
      stopped: true,
      stoppedKinds: ['component'],
    },
    error: null,
  })
  mocks.updateStatement.mockResolvedValue({ data: { id: 'swst_q1' }, error: null })
})

describe('DailyReviewView', () => {
  it('renders an empty day as "Nothing changed"', () => {
    render(
      <DailyReviewView
        review={EMPTY_DAY_DAILY_REVIEW_FIXTURE}
        canMaintain={true}
      />
    )
    expect(screen.getByText('Nothing changed')).toBeInTheDocument()
  })

  it('renders Changed grouped by module with separate tests-passing and reviewed states, Needs you, Differs, Worth reading, Waiting count, and unread page kinds', () => {
    render(
      <DailyReviewView
        review={FULL_DAY_DAILY_REVIEW_FIXTURE}
        canMaintain={true}
      />
    )

    const changedHeading = screen.getByRole('heading', { name: 'Changed' })
    expect(changedHeading).toBeInTheDocument()
    const changedSection = changedHeading.closest('section')!
    expect(
      within(changedSection).getByRole('link', { name: 'Late fees' })
    ).toBeInTheDocument()
    expect(
      within(changedSection).getByRole('link', { name: 'Tax calculation' })
    ).toBeInTheDocument()
    // Reviewed state is separate from tests passing
    expect(screen.getAllByText('Tests passing').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Not reviewed yet').length).toBeGreaterThan(0)
    expect(screen.getByText('Reviewed by a person')).toBeInTheDocument()
    expect(screen.getByText('Not in plan')).toBeInTheDocument()

    expect(screen.getByRole('heading', { name: 'Needs you' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Differs from what was agreed' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Worth reading' })
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Waiting' })).toBeInTheDocument()
    expect(screen.getByText('4 items waiting')).toBeInTheDocument()
    expect(screen.getByText('component')).toBeInTheDocument()
  })

  it('shows merged Issue evidence as review only, with a link to the open Issue', () => {
    render(<DailyReviewView canMaintain={true} review={{
      ...EMPTY_DAY_DAILY_REVIEW_FIXTURE,
      empty: false,
      mergedCloseout: { available: true, more: true, items: [{
        issueId: 'issue_verified', identifier: 'INV-8', title: 'Check closeout',
        number: 34, mergedAt: 1, hasOpenRun: true,
      }] },
    }} />)
    const section = screen.getByRole('heading', { name: 'Merged work with open Issues' }).closest('section')!
    expect(within(section).getByRole('link', { name: 'INV-8 Check closeout' })).toHaveAttribute('href', '/issues/INV-8')
    expect(within(section).getByText('PR #34 · Run still open')).toBeInTheDocument()
    expect(within(section).getByText(/Showing the 15 latest/)).toBeInTheDocument()
    expect(within(section).queryByRole('button')).not.toBeInTheDocument()
  })

  it('wires Mark reviewed, This surprised me, Use recommendation, Answer, Later, and Stop generating', async () => {
    render(
      <DailyReviewView
        review={FULL_DAY_DAILY_REVIEW_FIXTURE}
        canMaintain={true}
      />
    )

    // Mark reviewed on first unreviewed change
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark reviewed' })[0]!)
    await waitFor(() =>
      expect(mocks.markChangeReviewed).toHaveBeenCalledWith(
        'prj_inv',
        'bchg_1',
        true
      )
    )

    // This surprised me opens form and submits
    fireEvent.click(
      screen.getAllByRole('button', { name: 'This surprised me' })[0]!
    )
    fireEvent.change(
      screen.getByLabelText('Why was this unexpected? (optional)'),
      { target: { value: 'Grace period should stay 7 days.' } }
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'File issue and mark undecided' })
    )
    await waitFor(() =>
      expect(mocks.markChangeSurprised).toHaveBeenCalledWith(
        'prj_inv',
        'bchg_1',
        { note: 'Grace period should stay 7 days.' }
      )
    )
    expect(await screen.findByRole('link', { name: 'Filed INV-99' })).toBeInTheDocument()

    // Use recommendation on first question
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Use recommendation' })[0]!
    )
    await waitFor(() =>
      expect(mocks.updateStatement).toHaveBeenCalledWith(
        'prj_inv',
        'swst_q1',
        expect.objectContaining({
          expectedRevision: 1,
          intent: 'agreed',
          reviewed: true,
          question: null,
          recommendedAnswer: null,
        })
      )
    )

    // Later on second question
    fireEvent.click(screen.getAllByRole('button', { name: 'Later' })[0]!)
    await waitFor(() =>
      expect(mocks.deferQuestion).toHaveBeenCalledWith('swst_q2', '2026-11-23')
    )

    // Stop generating on unread page kind
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Stop generating' })[0]!
    )
    await waitFor(() =>
      expect(mocks.stopGeneratingPageKind).toHaveBeenCalledWith(
        'prj_inv',
        'component',
        true
      )
    )
    expect(await screen.findByText('Generation stopped')).toBeInTheDocument()
  })

  it('never renders a javascript: pullRequest URL as a clickable link', () => {
    const withUnsafePr = {
      ...FULL_DAY_DAILY_REVIEW_FIXTURE,
      changed: [
        {
          ...FULL_DAY_DAILY_REVIEW_FIXTURE.changed[0]!,
          changes: [
            {
              ...FULL_DAY_DAILY_REVIEW_FIXTURE.changed[0]!.changes[0]!,
              pullRequest: 'javascript:alert(1)',
            },
          ],
        },
      ],
    }
    render(<DailyReviewView review={withUnsafePr} canMaintain={false} />)
    expect(screen.queryByRole('link', { name: 'Pull request' })).toBeNull()
    expect(screen.getByText('Pull request javascript:alert(1)')).toBeInTheDocument()
  })
})
