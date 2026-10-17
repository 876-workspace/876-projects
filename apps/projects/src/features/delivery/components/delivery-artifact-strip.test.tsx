/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Plan, PlanPageSummary } from '@876/projects/contracts'
import { DeliveryArtifactStrip } from './delivery-artifact-strip'

const plansMocks = vi.hoisted(() => ({ summaries: vi.fn(), retrieve: vi.fn() }))

vi.mock('@/lib/client/plans', () => ({ plansClient: plansMocks }))

function planDetail(id: string, overrides?: Partial<Plan>): Plan {
  return {
    object: 'projects.plan',
    id,
    projectId: 'project',
    title: `Architecture ${id}`,
    kind: 'exploration',
    status: 'draft',
    summary: null,
    format: 'markdown',
    webUrl: `https://example.test/projects/project/plans/${id}`,
    updatedAt: 2,
    currentRevision: 1,
    page: {
      object: 'projects.plan-page',
      id,
      tenantId: 'tenant',
      projectId: 'project',
      slug: id,
      title: `Architecture ${id}`,
      body: 'Body',
      parentPageId: null,
      issueId: 'issue',
      runId: 'run',
      kind: null,
      planStatus: null,
      planSourceRef: null,
      planSummary: null,
      revisionCount: 1,
      authorUserId: null,
      authorExecutionId: null,
      createdAt: 1,
      updatedAt: 2,
    },
    associations: [],
    pinnedRuns: [],
    ...overrides,
  }
}
vi.mock('@876/ui/markdown', () => ({
  Markdown: ({ content }: { content: string }) => <p>{content}</p>,
}))

function page(id: string): PlanPageSummary {
  return {
    object: 'projects.plan-page',
    id,
    tenantId: 'tenant',
    projectId: 'project',
    slug: id,
    title: `Architecture ${id}`,
    parentPageId: null,
    issueId: 'issue',
    runId: 'run',
    kind: 'plan',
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
    plansMocks.retrieve.mockResolvedValue({
      data: planDetail('single', {
        page: {
          object: 'projects.plan-page',
          id: 'single',
          tenantId: 'tenant',
          projectId: 'project',
          slug: 'single',
          title: 'Architecture single',
          body: '# Objective\\n\\nRender narrative',
          parentPageId: null,
          issueId: 'issue',
          runId: 'run',
          kind: null,
          planStatus: null,
          planSourceRef: null,
          planSummary: null,
          revisionCount: 1,
          authorUserId: null,
          authorExecutionId: null,
          createdAt: 1,
          updatedAt: 2,
        },
      }),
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
    const summary = { ...page('first'), planStanding: 'current' as const }
    const detail = planDetail('first', {
      currentRevision: 3,
      page: {
        object: 'projects.plan-page',
        id: 'first',
        tenantId: 'tenant',
        projectId: 'project',
        slug: 'first',
        title: 'Architecture first',
        body: 'Durable design decisions',
        parentPageId: null,
        issueId: 'issue',
        runId: 'run',
        kind: null,
        planStatus: null,
        planSourceRef: null,
        planSummary: null,
        revisionCount: 3,
        authorUserId: null,
        authorExecutionId: 'execution',
        createdAt: 1,
        updatedAt: 2,
      },
    })
    plansMocks.retrieve.mockResolvedValue({ data: detail, error: null })
    render(
      <DeliveryArtifactStrip
        projectId="project"
        issueId="issue"
        pages={[summary]}
      />
    )
    expect(plansMocks.retrieve).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Architecture first/ }))
    expect(
      await screen.findByText('Durable design decisions')
    ).toBeInTheDocument()
    expect(plansMocks.retrieve).toHaveBeenCalledWith(
      'project',
      'first',
      expect.any(AbortSignal)
    )
    expect(screen.getByRole('link', { name: 'Open plan' })).toHaveAttribute(
      'href',
      '/projects/project/plans/first'
    )
    expect(
      screen.getByRole('link', {
        name: 'AI contribution · View author execution',
      })
    ).toHaveAttribute('href', '/delivery/executions/execution')
  })

  it('paginates within the same Issue and Run without duplicating documents', async () => {
    plansMocks.summaries.mockResolvedValue({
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
    expect(plansMocks.summaries).toHaveBeenCalledWith(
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
    plansMocks.summaries.mockResolvedValue({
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
