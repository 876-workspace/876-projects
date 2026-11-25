/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DecisionInboxItem } from '@876/projects/contracts'

const refresh = vi.fn()
const reviewDecision = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}))
vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: {
    reviewDecision: (...args: unknown[]) => reviewDecision(...args),
  },
}))

import { DecisionInboxView, decisionScopeHref } from './decision-inbox-view.js'

function item(overrides: Partial<DecisionInboxItem> = {}): DecisionInboxItem {
  return {
    object: 'projects.decision',
    id: 'dec_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    runId: null,
    planId: 'pl_1',
    phaseId: null,
    stepId: null,
    title: 'Use queues',
    kind: 'decision',
    createdByUserId: null,
    createdByExecutionId: 'exe_1',
    bodyMarkdown: 'Queue all writes.',
    category: null,
    adrNumber: null,
    status: 'proposed',
    supersededById: null,
    number: 1,
    displayId: 'D01',
    planKey: null,
    alternatives: [],
    consequencesMarkdown: '',
    decidedAt: null,
    decidedByUserId: null,
    decidedByExecutionId: null,
    provenance: 'native',
    sourceRef: null,
    currentRevision: 1,
    createdAt: 1700000000,
    updatedAt: 1700000000,
    scope: {
      kind: 'plan',
      label: 'Roadmap',
      runId: null,
      planId: 'pl_1',
      phaseId: null,
    },
    author: {
      kind: 'execution',
      label: 'Plan the API',
      executionId: 'exe_1',
      harnessKey: 'codex',
    },
    ...overrides,
  }
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('DecisionInboxView', () => {
  it('renders the three lists with scope link, author and rationale', () => {
    render(
      <DecisionInboxView
        projectId="prj_1"
        proposed={[item()]}
        accepted={[item({ id: 'dec_2', title: 'Use SQL', status: 'accepted' })]}
        replaced={[]}
      />
    )
    expect(screen.getByRole('region', { name: 'Needs review' })).toBeVisible()
    expect(screen.getByText('No decisions have been replaced.')).toBeVisible()
    expect(screen.getAllByRole('link', { name: 'Roadmap' })[0]).toHaveAttribute(
      'href',
      '/projects/prj_1/plans/pl_1'
    )
    expect(screen.getAllByText(/Plan the API \(codex\)/)).toHaveLength(2)
    expect(screen.getByText('Accepted', { selector: 'span' })).toBeVisible()
    // Only proposed rows offer review actions.
    expect(screen.getAllByRole('button', { name: 'Accept' })).toHaveLength(1)
  })

  it('expands the decision text', () => {
    render(
      <DecisionInboxView
        projectId="prj_1"
        proposed={[item()]}
        accepted={[]}
        replaced={[]}
      />
    )
    const toggle = screen.getByRole('button', { name: 'Show decision text' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('Queue all writes.')).not.toBeVisible()
    fireEvent.click(toggle)
    expect(screen.getByText('Queue all writes.')).toBeVisible()
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })

  it('accepts with a note and refreshes', async () => {
    reviewDecision.mockResolvedValue({ data: {}, error: null })
    render(
      <DecisionInboxView
        projectId="prj_1"
        proposed={[item()]}
        accepted={[]}
        replaced={[]}
      />
    )
    fireEvent.change(screen.getByLabelText('Note (optional)'), {
      target: { value: 'Agreed.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(reviewDecision).toHaveBeenCalledWith('dec_1', {
      status: 'accepted',
      note: 'Agreed.',
    })
  })

  it('rejects, and shows the error without refreshing on failure', async () => {
    reviewDecision.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Not allowed.' },
    })
    render(
      <DecisionInboxView
        projectId="prj_1"
        proposed={[item()]}
        accepted={[]}
        replaced={[]}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
    expect(await screen.findByText('Not allowed.')).toBeVisible()
    expect(reviewDecision).toHaveBeenCalledWith('dec_1', { status: 'rejected' })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('keeps Git-owned decisions read-only in the inbox and names the file', () => {
    render(
      <DecisionInboxView
        projectId="prj_1"
        proposed={[
          item({
            id: 'dec_git',
            displayId: 'ADR-0001',
            provenance: 'git',
            sourceRef: '.agents/adr/0001-ledger.md',
            scope: {
              kind: 'repository',
              label: '.agents/adr/0001-ledger.md',
              runId: null,
              planId: null,
              phaseId: null,
            },
            author: {
              kind: 'git',
              label: 'Git repository',
              executionId: null,
              harnessKey: null,
            },
          }),
        ]}
        accepted={[]}
        replaced={[]}
      />
    )

    expect(screen.getByText(/Read-only in Projects/)).toBeVisible()
    expect(screen.getByText('.agents/adr/0001-ledger.md')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull()
  })
})

describe('decisionScopeHref', () => {
  it('links plans and runs', () => {
    expect(
      decisionScopeHref('p', {
        kind: 'run',
        label: 'E-1',
        runId: 'r',
        planId: null,
        phaseId: null,
      })
    ).toBe('/runs/r')
  })
})
