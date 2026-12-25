/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsChanges, DocsWhy } from '@876/projects/contracts'
import { DocsWhyPanel } from '@/features/docs/components/docs-why-panel'
import { DocsChangesView } from '@/features/docs/components/docs-changes'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

afterEach(() => {
  cleanup()
})

describe('ReleaseShippedPill and surface integrations', () => {
  it('shows shipped pills on Docs Why and Docs Changes when release status is supplied', () => {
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
      </>
    )

    expect(screen.getAllByText('Shipped in api 0.3.0')).toHaveLength(2)
    expect(screen.getByText('Merged, not released')).toBeInTheDocument()
  })
})
