/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WikiPage, WikiPageSummary } from '@876/projects/contracts'
import { DeliveryArtifactStrip } from './delivery-artifact-strip'

const mocks = vi.hoisted(() => ({ retrieve: vi.fn(), summaries: vi.fn() }))
vi.mock('@/lib/client/collaboration', () => ({ wikiClient: mocks }))
vi.mock('@876/ui/markdown', () => ({
  Markdown: ({ content }: { content: string }) => <p>{content}</p>,
}))

function page(id: string): WikiPageSummary {
  return {
    object: 'projects.wiki-page',
    id,
    tenantId: 'tenant',
    projectId: 'project',
    slug: id,
    title: `Architecture ${id}`,
    parentPageId: null,
    issueId: 'issue',
    runId: 'run',
    kind: 'architecture',
    planStatus: null,
    planSourceRef: null,
    planSummary: null,
    createdAt: 1,
    updatedAt: 2,
  }
}

beforeEach(() => vi.resetAllMocks())
describe('linked documents', () => {
  it('shows current plans separately and collapses previous plans without guessing legacy standing', () => {
    render(
      <DeliveryArtifactStrip
        projectId="project"
        pages={[
          {
            ...page('current'),
            planStanding: 'current',
            linkRole: 'primary_plan',
          },
          { ...page('previous'), planStanding: 'previous' },
          page('legacy'),
        ]}
      />
    )
    expect(
      screen.getByRole('heading', { name: 'Current plan' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Supporting documents' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('Previous plans (1)').closest('details')
    ).not.toHaveAttribute('open')
    expect(
      screen.queryByRole('heading', { name: 'Linked documents' })
    ).not.toBeInTheDocument()
  })
  it('uses a singular revision and repairs legacy newline escapes in the reader', async () => {
    mocks.retrieve.mockResolvedValue({
      data: {
        ...page('single'),
        body: '# Objective\\n\\nRender narrative',
        revisionCount: 1,
        authorExecutionId: null,
        authorUserId: null,
      },
      error: null,
    })
    render(
      <DeliveryArtifactStrip projectId="project" pages={[page('single')]} />
    )
    fireEvent.click(screen.getByRole('button', { name: /Architecture single/ }))
    expect(await screen.findByText(/1 revision$/)).toBeInTheDocument()
    expect(screen.getByText(/# Objective/).textContent).toBe(
      '# Objective\n\nRender narrative'
    )
    expect(
      screen.getByText('Legacy document · provenance unavailable')
    ).toBeInTheDocument()
  })
  it('loads bodies only when opened and links revision history and execution authorship', async () => {
    const summary = page('first')
    const detail: WikiPage = {
      ...summary,
      body: 'Durable design decisions',
      revisionCount: 3,
      authorExecutionId: 'execution',
      authorUserId: null,
    }
    mocks.retrieve.mockResolvedValue({ data: detail, error: null })
    render(
      <DeliveryArtifactStrip
        projectId="project"
        issueId="issue"
        pages={[summary]}
      />
    )
    expect(mocks.retrieve).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Architecture first/ }))
    expect(
      await screen.findByText('Durable design decisions')
    ).toBeInTheDocument()
    expect(mocks.retrieve).toHaveBeenCalledWith(
      'project',
      'first',
      expect.any(AbortSignal)
    )
    expect(screen.getByRole('link', { name: /full page/ })).toHaveAttribute(
      'href',
      '/projects/project/wiki/first'
    )
    expect(
      screen.getByRole('link', {
        name: 'AI contribution · View author execution',
      })
    ).toHaveAttribute('href', '/delivery/executions/execution')
  })

  it('paginates within the same Issue and Run without duplicating documents', async () => {
    mocks.summaries.mockResolvedValue({
      data: { data: [page('first'), page('second')], has_more: false },
      error: null,
    })
    render(
      <DeliveryArtifactStrip
        projectId="project"
        issueId="issue"
        runId="run"
        pages={[page('first')]}
        hasMore
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Load more documents' }))
    expect(
      await screen.findByRole('button', { name: /Architecture second/ })
    ).toBeInTheDocument()
    expect(mocks.summaries).toHaveBeenCalledWith(
      'project',
      {
        issueId: 'issue',
        runId: 'run',
        startingAfter: 'first',
        limit: 25,
      },
      expect.any(AbortSignal)
    )
    expect(
      screen.getAllByRole('button', { name: /Architecture first/ })
    ).toHaveLength(1)
    expect(
      screen.queryByRole('button', { name: 'Load more documents' })
    ).not.toBeInTheDocument()
  })

  it('keeps existing documents and a retry action after pagination fails', async () => {
    mocks.summaries.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/internal-error',
        message: 'Documents unavailable.',
      },
    })
    render(
      <DeliveryArtifactStrip
        projectId="project"
        pages={[page('first')]}
        hasMore
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Load more documents' }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Load more documents' })
      ).toBeEnabled()
    )
    expect(screen.getByText('Documents unavailable.')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Architecture first/ })
    ).toBeInTheDocument()
  })
})
