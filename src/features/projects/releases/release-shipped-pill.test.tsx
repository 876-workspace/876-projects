/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsChanges, DocsWhy } from '@876/projects/contracts'
import { DocsWhyPanel } from '@/features/docs/components/docs-why-panel'
import { DocsChangesView } from '@/features/docs/components/docs-changes'
import { TriageInbox } from '@/features/triage/components/triage-inbox'
import { ReleaseShippedPill } from './release-shipped-pill.js'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

afterEach(() => {
  cleanup()
})

describe('ReleaseShippedPill and surface integrations', () => {
  it('renders exact shipped strings for issue and docs surfaces', () => {
    const { rerender } = render(
      <ReleaseShippedPill state={{ kind: 'waiting' }} surface="issue" />
    )
    expect(screen.getByText('Waiting for release')).toBeInTheDocument()

    rerender(
      <ReleaseShippedPill
        state={{ kind: 'staging', unit: 'api', version: '0.2.0' }}
        surface="issue"
      />
    )
    expect(screen.getByText('In staging')).toBeInTheDocument()

    rerender(
      <ReleaseShippedPill
        state={{ kind: 'shipped', unit: 'api', version: '0.2.0' }}
        surface="issue"
      />
    )
    expect(screen.getByText('Shipped in api 0.2.0')).toBeInTheDocument()

    rerender(
      <ReleaseShippedPill state={{ kind: 'unreleased' }} surface="docs" />
    )
    expect(screen.getByText('Merged, not released')).toBeInTheDocument()
  })

  it('shows shipped pills on Docs Why, Docs Changes, and Triage when release status is supplied', () => {
    const whyData: DocsWhy = {
      object: 'projects.docs-why',
      decisions: [],
      statements: [],
      changedBy: [
        {
          runId: 'run_1',
          title: 'Fix OAuth redirect',
          completedAt: 1700000000,
          issueIdentifier: 'PRJ-1',
          hasWalkthrough: false,
        },
        {
          runId: 'run_2',
          title: 'Update docs copy',
          completedAt: 1700000100,
          issueIdentifier: 'PRJ-2',
          hasWalkthrough: false,
        },
      ],
    }

    const changesData: DocsChanges = {
      object: 'projects.docs-changes',
      hasMore: false,
      nextCursor: null,
      entries: [
        {
          runId: 'run_1',
          runTitle: 'Fix OAuth redirect',
          completedAt: 1700000000,
          issueIdentifier: 'PRJ-1',
          outcome: null,
          howItWorks: null,
          pages: [],
          decisions: [],
          behaviourChanges: [],
        },
      ],
    }

    render(
      <>
        <DocsWhyPanel
          projectId="prj_1"
          data={whyData}
          releaseStateByRunId={{
            run_1: { kind: 'shipped', unit: 'api', version: '0.3.0' },
            run_2: { kind: 'unreleased' },
          }}
        />
        <DocsChangesView
          projectId="prj_1"
          data={changesData}
          releaseStateByRunId={{
            run_1: { kind: 'shipped', unit: 'api', version: '0.3.0' },
          }}
        />
        <TriageInbox
          teamId="team_1"
          teamName="Platform"
          canEdit={false}
          initialItems={[
            {
              issueId: 'iss_1',
              identifier: 'PRJ-1',
              title: 'Investigate timeout',
              source: 'github',
              enteredAt: 1700000000,
            } as never,
          ]}
          shippedStateByIssueId={{
            iss_1: { kind: 'waiting' },
          }}
        />
      </>
    )

    expect(screen.getAllByText('Shipped in api 0.3.0')).toHaveLength(2)
    expect(screen.getByText('Merged, not released')).toBeInTheDocument()
    expect(screen.getByText('Waiting for release')).toBeInTheDocument()
  })
})
