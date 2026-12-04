import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Plan } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  retrieve: vi.fn(),
  history: vi.fn(),
  executionRetrieve: vi.fn(),
  labels: vi.fn(),
  documents: vi.fn(() => null),
  notFound: vi.fn(() => {
    throw new Error('not-found')
  }),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    plans: {
      list: mocks.list,
      retrieve: mocks.retrieve,
      history: mocks.history,
    },
    delivery: {
      executions: {
        retrieve: mocks.executionRetrieve,
      },
    },
  },
}))

vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.labels,
}))
vi.mock('./plan-lineage-data.js', () => ({ PlanLineageData: () => null }))
vi.mock('./plan-documents-data.js', () => ({
  PlanDocumentsData: mocks.documents,
}))

vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  usePathname: () => '/projects/prj_1/plans',
  useSearchParams: () => new URLSearchParams('kind=project&starting_after=p1'),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}))

import { PlanData, PlansData, serializePlansQuery } from './plans-data.js'
import { PlanFilterBar } from './plan-filter-bar'
import { planKindLabel } from '../mappers.js'

function makePlan(overrides?: Partial<Plan>): Plan {
  return {
    object: 'projects.plan',
    id: 'plan_1',
    projectId: 'prj_1',
    title: 'Intent',
    kind: 'exploration',
    status: 'draft',
    summary: 'Why this exists',
    format: 'markdown',
    webUrl: 'https://example.test/projects/prj_1/plans/plan_1',
    updatedAt: 1700000000,
    currentRevision: 3,
    page: {
      object: 'projects.plan-page',
      id: 'plan_1',
      tenantId: 'org_1',
      projectId: 'prj_1',
      slug: 'intent',
      title: 'Intent',
      body: '# Intent\n\nDesign before work',
      issueId: null,
      runId: null,
      kind: null,
      planStatus: null,
      planSourceRef: null,
      planSummary: null,
      revisionCount: 3,
      authorUserId: 'usr_1',
      authorExecutionId: null,
      createdAt: 1700000000,
      updatedAt: 1700000000,
    },
    associations: [],
    pinnedRuns: [],
    ...overrides,
  }
}

function listEnvelope<T>(rows: T[], hasMore: boolean) {
  return {
    data: {
      object: 'list',
      data: rows,
      has_more: hasMore,
      url: '/plans',
      total_count: rows.length,
    },
    error: null,
  }
}

function summaryOf(plan: Plan) {
  return {
    object: 'projects.plan' as const,
    id: plan.id,
    projectId: plan.projectId,
    title: plan.title,
    kind: plan.kind,
    status: plan.status,
    summary: plan.summary,
    format: 'markdown' as const,
    webUrl: plan.webUrl,
    updatedAt: plan.updatedAt,
    currentRevision: plan.currentRevision,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.labels.mockResolvedValue({ labels: { usr_1: 'Ada' }, error: null })
})

describe('Plan status heading', () => {
  it('offers every lifecycle choice and clears the cursor on All plans', () => {
    render(
      <PlanFilterBar
        base="/projects/prj_1/plans"
        status="active"
        kind="project"
      />
    )
    expect(screen.getByRole('heading', { name: 'Plans: Active' })).toBeVisible()
    expect(screen.queryByRole('navigation')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Change plans view' }))
    for (const name of [
      'All plans',
      'Draft',
      'Active',
      'Completed',
      'Superseded',
    ])
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'All plans' })).toHaveAttribute(
      'href',
      '/projects/prj_1/plans?kind=project&status=all'
    )
  })
})

describe('PlansData list', () => {
  it('renders an empty state without pagination', async () => {
    mocks.list.mockResolvedValue(listEnvelope([], false))
    render(await PlansData({ orgId: 'org_1', projectId: 'prj_1', query: {} }))
    expect(screen.getByText('No plans match this view')).toBeInTheDocument()
    expect(screen.queryByText('Next plans')).not.toBeInTheDocument()
  })

  it('renders plan rows with detail links', async () => {
    const plan = makePlan()
    mocks.list.mockResolvedValue(listEnvelope([summaryOf(plan)], false))
    render(await PlansData({ orgId: 'org_1', projectId: 'prj_1', query: {} }))
    const link = screen.getByRole('link', { name: 'Intent' })
    expect(link).toHaveAttribute('href', '/projects/prj_1/plans/plan_1')
    expect(screen.getByText('Why this exists')).toBeInTheDocument()
    expect(screen.queryByText('Next plans')).not.toBeInTheDocument()
  })

  it('paginates from the last plan id', async () => {
    const first = makePlan()
    const second = makePlan({ id: 'plan_2', title: 'Second' })
    mocks.list.mockResolvedValue(
      listEnvelope([summaryOf(first), summaryOf(second)], true)
    )
    render(await PlansData({ orgId: 'org_1', projectId: 'prj_1', query: {} }))
    const next = screen.getByRole('button', { name: 'Next plans' })
    expect(next.getAttribute('href') ?? '').toContain('starting_after=plan_2')
  })

  it('keeps the list shell visible when loading fails', async () => {
    mocks.list.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    render(await PlansData({ orgId: 'org_1', projectId: 'prj_1', query: {} }))
    expect(screen.getByText('Plans could not be loaded')).toBeInTheDocument()
  })

  it('preserves every supported filter while pagination changes only the cursor', async () => {
    const first = makePlan()
    const second = makePlan({ id: 'plan_2', title: 'Second' })
    mocks.list.mockResolvedValue(
      listEnvelope([summaryOf(first), summaryOf(second)], true)
    )
    render(
      await PlansData({
        orgId: 'org_1',
        projectId: 'prj_1',
        query: {
          status: 'active',
          kind: 'goal-plan',
          goalId: 'ph_1',
          limit: 50,
        },
      })
    )
    const next = screen.getByRole('button', { name: 'Next plans' })
    const href = next.getAttribute('href') ?? ''
    expect(href).toContain('status=active')
    expect(href).toContain('kind=goal-plan')
    expect(href).toContain('goalId=ph_1')
    expect(href).toContain('limit=50')
    expect(href).toContain('starting_after=plan_2')
  })

  it('renders the goal-plan kind as Goal Plan', () => {
    expect(planKindLabel('goal-plan')).toBe('Goal Plan')
    expect(planKindLabel('exploration')).toBe('exploration')
  })

  it('renders the goal-plan kind as Goal Plan in list rows', async () => {
    const plan = makePlan({ kind: 'goal-plan' })
    mocks.list.mockResolvedValue(listEnvelope([summaryOf(plan)], false))
    render(await PlansData({ orgId: 'org_1', projectId: 'prj_1', query: {} }))
    expect(screen.getByText(/Goal Plan/)).toBeInTheDocument()
  })

  it('serializes supported filters and resets the cursor when filters change', () => {
    expect(
      serializePlansQuery({
        status: 'active',
        kind: 'goal-plan',
        limit: 50,
      })
    ).toBe('status=active&kind=goal-plan&limit=50')
    expect(serializePlansQuery({})).toBe('')
  })
})

describe('PlanData reader', () => {
  function revisionEnvelope() {
    return listEnvelope(
      [
        {
          object: 'projects.plan-revision',
          id: 'rev_human',
          planId: 'plan_1',
          title: 'Human edit',
          authorUserId: 'usr_1',
          authorExecutionId: null,
          createdAt: 1700000000,
        },
        {
          object: 'projects.plan-revision',
          id: 'rev_ai',
          planId: 'plan_1',
          title: 'Agent edit',
          authorUserId: null,
          authorExecutionId: 'agex_1',
          createdAt: 1700000100,
        },
        {
          object: 'projects.plan-revision',
          id: 'rev_unknown',
          planId: 'plan_1',
          title: 'Legacy edit',
          authorUserId: null,
          authorExecutionId: null,
          createdAt: 1700000200,
        },
      ],
      false
    )
  }

  it('renders stored rich documents through the static reader', async () => {
    const plan = makePlan()
    plan.page.contentFormat = 'richdoc'
    plan.page.content = {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_p1',
          type: 'heading',
          data: {
            level: 2,
            content: [{ type: 'text', text: 'Rich heading' }],
          },
        },
      ],
    }
    mocks.retrieve.mockResolvedValue({ data: plan, error: null })
    mocks.history.mockResolvedValue(revisionEnvelope())
    const { container } = render(
      await PlanData({
        orgId: 'org_1',
        projectId: 'prj_1',
        planId: 'plan_1',
        canEdit: false,
      })
    )
    expect(container.querySelector('.rd-reader')).not.toBeNull()
    expect(screen.getByText('Rich heading')).toBeInTheDocument()
    expect(mocks.documents).toHaveBeenCalledWith(
      { orgId: 'org_1', projectId: 'prj_1', planId: 'plan_1' },
      undefined
    )
  })

  it('falls back to Markdown when stored rich content is invalid', async () => {
    const plan = makePlan()
    plan.page.contentFormat = 'richdoc'
    plan.page.content = { schema: '876.richdoc', version: 99, blocks: [] }
    mocks.retrieve.mockResolvedValue({ data: plan, error: null })
    mocks.history.mockResolvedValue(revisionEnvelope())
    const { container } = render(
      await PlanData({
        orgId: 'org_1',
        projectId: 'prj_1',
        planId: 'plan_1',
        canEdit: false,
      })
    )
    expect(container.querySelector('.rd-reader')).toBeNull()
    expect(screen.getByText('Design before work')).toBeInTheDocument()
  })

  it('shows human and AI revision authors without fabricating revision URLs', async () => {
    mocks.retrieve.mockResolvedValue({ data: makePlan(), error: null })
    mocks.history.mockResolvedValue(revisionEnvelope())
    const { container } = render(
      await PlanData({
        orgId: 'org_1',
        projectId: 'prj_1',
        planId: 'plan_1',
        canEdit: false,
      })
    )
    expect(screen.getAllByText('Ada')).toHaveLength(2)
    expect(
      screen.getByRole('link', { name: 'Agent execution' })
    ).toHaveAttribute('href', '/runs/executions/agex_1')
    expect(screen.getByText('Unknown editor')).toBeInTheDocument()
    const hrefs = Array.from(container.querySelectorAll('a')).map(
      (anchor) => anchor.getAttribute('href') ?? ''
    )
    expect(hrefs).not.toContainEqual(expect.stringContaining('rev_human'))
    expect(hrefs).not.toContainEqual(expect.stringContaining('rev_ai'))
    expect(hrefs).not.toContainEqual(expect.stringContaining('revision'))
  })

  it('shows kind metadata with combined AI and user plan authorship', async () => {
    const plan = makePlan()
    plan.page.authorExecutionId = 'agex_1'
    mocks.retrieve.mockResolvedValue({ data: plan, error: null })
    mocks.history.mockResolvedValue(listEnvelope([], false))
    mocks.executionRetrieve.mockResolvedValue({
      data: {
        modelKey: null,
        rawModelIdentifier: 'Test Model',
        modelProviderKey: null,
        harnessKey: null,
        routeKey: null,
        role: 'implementer',
      },
      error: null,
    })
    render(
      await PlanData({
        orgId: 'org_1',
        projectId: 'prj_1',
        planId: 'plan_1',
        canEdit: false,
      })
    )
    expect(screen.getByText('exploration')).toBeInTheDocument()
    expect(screen.queryByText('Written by')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /via/ }))
    expect(await screen.findByText('Test Model')).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText(/Updated/)).toBeInTheDocument()
    expect(mocks.executionRetrieve).toHaveBeenCalledWith('org_1', 'agex_1')
  })

  it('links real Goal/Issue targets and pinned Run revisions', async () => {
    mocks.retrieve.mockResolvedValue({
      data: makePlan({
        associations: [
          {
            targetType: 'issue',
            targetId: 'iss_1',
            relation: 'plans',
            title: 'Issue one',
          },
          {
            targetType: 'goal',
            targetId: 'ph_1',
            relation: 'context',
            title: 'Goal one',
          },
        ],
        pinnedRuns: [{ id: 'run_1', planRevisionId: 'rev_human' }],
      }),
      error: null,
    })
    mocks.history.mockResolvedValue(listEnvelope([], false))
    render(
      await PlanData({
        orgId: 'org_1',
        projectId: 'prj_1',
        planId: 'plan_1',
        canEdit: false,
      })
    )
    const issueLinks = screen.getAllByRole('link', { name: 'Issue one' })
    expect(issueLinks).toHaveLength(2)
    for (const link of issueLinks) {
      expect(link).toHaveAttribute('href', '/issues/iss_1')
    }
    expect(screen.getByRole('link', { name: 'Goal one' })).toHaveAttribute(
      'href',
      '/goals/ph_1'
    )
    expect(screen.getByRole('link', { name: 'run_1' })).toHaveAttribute(
      'href',
      '/runs/run_1'
    )
    expect(screen.getByText('rev_human')).toBeInTheDocument()
  })

  it('groups related work by hierarchy with goals before issues', async () => {
    mocks.retrieve.mockResolvedValue({
      data: makePlan({
        associations: [
          {
            targetType: 'issue',
            targetId: 'iss_1',
            relation: 'plans',
            title: 'Issue one',
          },
          {
            targetType: 'goal',
            targetId: 'ph_1',
            relation: 'context',
            title: 'Goal one',
          },
        ],
        pinnedRuns: [],
      }),
      error: null,
    })
    mocks.history.mockResolvedValue(listEnvelope([], false))
    const { container } = render(
      await PlanData({
        orgId: 'org_1',
        projectId: 'prj_1',
        planId: 'plan_1',
        canEdit: false,
      })
    )
    expect(screen.getByText('Goals')).toBeInTheDocument()
    expect(screen.getByText('Issues')).toBeInTheDocument()
    const headings = Array.from(container.querySelectorAll('h3')).map(
      (heading) => heading.textContent
    )
    expect(headings.indexOf('Goals')).toBeLessThan(headings.indexOf('Issues'))
  })
})
