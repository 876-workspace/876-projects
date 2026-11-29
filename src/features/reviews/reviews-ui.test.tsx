/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const updateFinding = vi.fn()
const retrieveFinding = vi.fn()
vi.mock('@/lib/client', () => ({
  client: {
    reviews: {
      updateFinding: (...args: unknown[]) => updateFinding(...args),
      retrieveFinding: (...args: unknown[]) => retrieveFinding(...args),
    },
  },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { Markdown } from '@/components/ui/components/markdown'
import { FindingContextProvider } from './finding-context'
import { finding, review } from './fixtures'
import { QualitySummary } from './quality-summary'
import { ReviewPanel } from './review-panel'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const two = [
  finding(),
  finding({
    id: 'rfind_2',
    position: 1,
    label: 'F02',
    title: 'Wrong type',
    severity: 'minor',
  }),
]

describe('ReviewPanel', () => {
  it('renders a review with both findings', () => {
    render(<ReviewPanel reviews={[review()]} findings={two} canWrite />)
    expect(screen.getByText('Verdict: Changes requested')).toBeVisible()
    expect(screen.getByText('Missing test')).toBeVisible()
    expect(screen.getByText('Wrong type')).toBeVisible()
    expect(screen.getByText('F01')).toBeVisible()
    expect(screen.getByText('F02')).toBeVisible()
    expect(screen.getByText('Severity: Major')).toBeVisible()
  })

  it('says "Not reviewed" when there are no reviews', () => {
    render(<ReviewPanel reviews={[]} findings={[]} canWrite />)
    expect(screen.getByText('Not reviewed')).toBeVisible()
  })

  it('hides status actions without write permission', () => {
    render(<ReviewPanel reviews={[review()]} findings={two} canWrite={false} />)
    expect(screen.queryByRole('button', { name: 'Mark verified' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
  })

  it('calls the update with the chosen status', async () => {
    updateFinding.mockResolvedValue({ data: finding(), error: null })
    render(<ReviewPanel reviews={[review()]} findings={[finding()]} canWrite />)
    fireEvent.click(screen.getByRole('button', { name: 'Mark addressed' }))
    expect(updateFinding).toHaveBeenCalledWith('rfind_1', {
      status: 'addressed',
      note: null,
    })
  })
})

describe('finding mentions', () => {
  it('renders a label mention as a chip with severity and status', () => {
    render(
      <FindingContextProvider value={{ findings: two, canRead: true }}>
        <Markdown content="See [[finding:F01]]." />
      </FindingContextProvider>
    )
    fireEvent.focus(screen.getByRole('button', { name: 'Finding F01' }))
    expect(
      screen.getByRole('button', { name: 'Finding F01' })
    ).toHaveTextContent('F01 · major · open')
    expect(screen.getByText('src/a.ts:3-9', { exact: false })).toBeVisible()
    expect(retrieveFinding).not.toHaveBeenCalled()
  })

  it('renders plain text and fetches nothing without read access', () => {
    render(
      <FindingContextProvider value={{ findings: [], canRead: false }}>
        <Markdown content="See [[finding:rfind_9]]." />
      </FindingContextProvider>
    )
    expect(screen.queryByRole('button')).toBeNull()
    expect(retrieveFinding).not.toHaveBeenCalled()
  })
})

describe('QualitySummary', () => {
  const group = {
    modelKey: 'm',
    modelFamily: null,
    harnessKey: 'h',
    effort: null,
    sampleSize: 1,
    executions: 4,
    reviewed: 0,
    unreviewed: 4,
    reviewCoverage: null,
    reviewers: { human: 0, agent: 0 },
    firstPassAccepted: 0,
    firstPassReviewed: 0,
    firstPassRate: null,
    findings: 0,
    findingsPerReviewed: null,
    findingsBySeverity: {},
    findingsByCategory: {},
    excludedFindings: {
      brief_ambiguity: 0,
      environment: 0,
      preexisting: 0,
      review_error: 0,
      unknown: 0,
    },
    reworkExecutions: 0,
    repairAttempts: 0,
    repairVerified: 0,
    repairRate: null,
    escapedFindings: 0,
    acceptedExecutions: 0,
    escapeRate: null,
    byWork: { implementation: 0, corrective: 0, review: 0 },
    usage: { firstAttempt: null, corrections: null },
  }

  it('prints n/a for null figures and the API notes', () => {
    render(
      <QualitySummary
        quality={{
          role: 'originating',
          groups: [group],
          notes: ['Rates need at least five reviewed Executions.'],
        }}
      />
    )
    expect(screen.getAllByText('n/a').length).toBeGreaterThanOrEqual(3)
    expect(
      screen.getByText('Rates need at least five reviewed Executions.')
    ).toBeVisible()
  })
})
