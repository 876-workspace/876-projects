import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Plan } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  linksUpdate: vi.fn(),
  createWork: vi.fn(),
  searchIssues: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}))

vi.mock('@/lib/client/plans', () => ({
  plansClient: {
    linksUpdate: mocks.linksUpdate,
    createWork: mocks.createWork,
  },
}))

vi.mock('@/lib/client', () => ({
  issuesClient: { search: mocks.searchIssues },
}))

import { PlanWorkForm } from './plan-work-form'

function makePlan(overrides?: Partial<Plan>): Plan {
  return {
    object: 'projects.plan',
    id: 'wpg_1',
    projectId: 'prj_1',
    title: 'Intent',
    kind: 'exploration',
    status: 'draft',
    summary: null,
    format: 'markdown',
    webUrl: 'https://example.test/projects/prj_1/plans/wpg_1',
    updatedAt: 1700000000,
    currentRevision: 3,
    page: {
      object: 'projects.plan-page',
      id: 'wpg_1',
      tenantId: 'org_1',
      projectId: 'prj_1',
      slug: 'intent',
      title: 'Intent',
      body: 'Design before work',
      parentPageId: null,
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

const milestones = [{ id: 'ph_1', label: 'Milestone one' }]
const workItemTypes = [
  { key: 'task', label: 'Task' },
  { key: 'feature', label: 'Feature' },
]

function searchPage(
  results: { id: string; identifier: string; title: string }[],
  hasMore = false,
  nextCursor: string | null = null
) {
  return {
    data: {
      results: results.map((result) => ({
        ...result,
        stateCategory: 'todo',
        stateName: 'To do',
        projectKey: 'PROJ',
      })),
      hasMore,
      nextCursor,
    },
    error: null,
  }
}

function renderForm(plan?: Plan) {
  render(
    <PlanWorkForm
      projectId="prj_1"

      initialPlan={plan ?? makePlan()}
      milestones={milestones}
      workItemTypes={workItemTypes}
      milestoneOwnerField={
        <div>
          <label htmlFor="milestone-owner">Owner (optional)</label>
          <select id="milestone-owner" name="ownerUserId">
            <option value="">Unassigned</option>
            <option value="usr_owner">Project owner</option>
          </select>
        </div>
      }
    />
  )
}

function createIssuesWithType(titles: string, typeKey = 'task') {
  fireEvent.change(screen.getByLabelText('Action'), {
    target: { value: 'create-issues' },
  })
  fireEvent.change(
    screen.getByLabelText('Issue titles · one per line, up to 20'),
    { target: { value: titles } }
  )
  fireEvent.change(screen.getByLabelText('Work item type'), {
    target: { value: typeKey },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.linksUpdate.mockResolvedValue({
    data: makePlan(),
    error: null,
  })
  mocks.createWork.mockResolvedValue({ data: makePlan(), error: null })
  mocks.searchIssues.mockResolvedValue(searchPage([]))
})

async function chooseIssue(identifier: string, title: string) {
  fireEvent.click(
    await screen.findByRole('option', {
      name: new RegExp(`${identifier}.*${title}`),
    })
  )
}

describe('PlanWorkForm explicit submit', () => {
  it('makes no API call on render or action change (no automatic Run)', () => {
    renderForm()
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
    expect(mocks.createWork).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'create-issues' },
    })
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'plan' },
    })
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
    expect(mocks.createWork).not.toHaveBeenCalled()
  })

  it('links an issue only on submit and navigates to the Plan', async () => {
    mocks.searchIssues.mockResolvedValue(
      searchPage([{ id: 'iss_2', identifier: 'PROJ-2', title: 'Issue two' }])
    )
    renderForm()
    fireEvent.change(screen.getByLabelText('Issue'), {
      target: { value: 'Issue two' },
    })
    await chooseIssue('PROJ-2', 'Issue two')
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() =>
      expect(mocks.linksUpdate).toHaveBeenCalledWith('prj_1', 'wpg_1', [
        { targetType: 'issue', targetId: 'iss_2', relation: 'plans' },
      ])
    )
    expect(mocks.push).toHaveBeenCalledWith('/projects/prj_1/plans/wpg_1')
  })

  it('searches the Project by Issue title', async () => {
    mocks.searchIssues.mockResolvedValue(
      searchPage([{ id: 'iss_2', identifier: 'PROJ-2', title: 'Issue two' }])
    )
    renderForm()
    fireEvent.change(screen.getByLabelText('Issue'), {
      target: { value: 'two' },
    })
    expect(
      await screen.findByRole('option', { name: /PROJ-2.*Issue two/ })
    ).toBeInTheDocument()
    expect(mocks.searchIssues).toHaveBeenCalledWith(
      { q: 'two', projectId: 'prj_1' },
      expect.anything()
    )
  })

  it('selects a bounded search result with the keyboard and retains its ID', async () => {
    mocks.searchIssues.mockResolvedValue(
      searchPage([
        { id: 'iss_7', identifier: 'PROJ-7', title: 'Keyboard selection' },
      ])
    )
    renderForm()
    const input = screen.getByLabelText('Issue')
    fireEvent.change(input, { target: { value: 'PROJ-7' } })
    await screen.findByRole('option', {
      name: /PROJ-7.*Keyboard selection/,
    })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText('PROJ-7 · Keyboard selection')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() =>
      expect(mocks.linksUpdate).toHaveBeenCalledWith('prj_1', 'wpg_1', [
        { targetType: 'issue', targetId: 'iss_7', relation: 'plans' },
      ])
    )
  })

  it('paginates bounded server matches beyond the first search page', async () => {
    const firstPage = Array.from({ length: 25 }, (_, index) => ({
      id: `iss_${index + 1}`,
      identifier: `PROJ-${index + 1}`,
      title: `Result ${index + 1}`,
    }))
    mocks.searchIssues
      .mockResolvedValueOnce(searchPage(firstPage, true, 'iss_25'))
      .mockResolvedValueOnce(
        searchPage([{ id: 'iss_26', identifier: 'PROJ-26', title: 'Far away' }])
      )
    renderForm()
    fireEvent.change(screen.getByLabelText('Issue'), {
      target: { value: 'result' },
    })
    expect(
      await screen.findByRole('option', { name: /PROJ-25.*Result 25/ })
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Load more results' }))
    expect(
      await screen.findByRole('option', { name: /PROJ-26.*Far away/ })
    ).toBeInTheDocument()
    expect(mocks.searchIssues).toHaveBeenLastCalledWith(
      { q: 'result', projectId: 'prj_1', startingAfter: 'iss_25' },
      expect.anything()
    )
  })

  it('requires an issue choice before linking', async () => {
    renderForm()
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    expect(
      await screen.findByText('Choose an issue to link.')
    ).toBeInTheDocument()
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
  })

  it('preserves other associations and never submits read-only titles', async () => {
    mocks.searchIssues.mockResolvedValue(
      searchPage([{ id: 'iss_2', identifier: 'PROJ-2', title: 'Issue two' }])
    )
    renderForm(
      makePlan({
        associations: [
          {
            targetType: 'issue',
            targetId: 'iss_1',
            relation: 'plans',
            title: 'Existing issue',
          },
          {
            targetType: 'milestone',
            targetId: 'ph_1',
            relation: 'context',
            title: 'Milestone title',
          },
        ],
      })
    )
    fireEvent.change(screen.getByLabelText('Issue'), {
      target: { value: 'Issue two' },
    })
    await chooseIssue('PROJ-2', 'Issue two')
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() => expect(mocks.linksUpdate).toHaveBeenCalledTimes(1))
    const payload = mocks.linksUpdate.mock.calls[0][2] as Record<
      string,
      unknown
    >[]
    expect(payload).toHaveLength(3)
    expect(payload).toContainEqual({
      targetType: 'issue',
      targetId: 'iss_1',
      relation: 'plans',
    })
    expect(payload).toContainEqual({
      targetType: 'issue',
      targetId: 'iss_2',
      relation: 'plans',
    })
    expect(payload).toContainEqual({
      targetType: 'milestone',
      targetId: 'ph_1',
      relation: 'context',
    })
    for (const link of payload) expect(link).not.toHaveProperty('title')
  })

  it('creates issues from one title per line with the configured type', async () => {
    renderForm()
    createIssuesWithType('First\n\nSecond\n')
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() =>
      expect(mocks.createWork).toHaveBeenCalledWith('prj_1', 'wpg_1', {
        action: 'create-issues',
        items: [
          { title: 'First', typeKey: 'task' },
          { title: 'Second', typeKey: 'task' },
        ],
      })
    )
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
  })

  it('requires a work item type before creating issues', async () => {
    renderForm()
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'create-issues' },
    })
    fireEvent.change(
      screen.getByLabelText('Issue titles · one per line, up to 20'),
      { target: { value: 'First' } }
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    expect(
      await screen.findByText('Choose a work item type for the new issues.')
    ).toBeInTheDocument()
    expect(mocks.createWork).not.toHaveBeenCalled()
  })

  it('preselects the Plan’s single linked milestone and submits its ID', async () => {
    renderForm(
      makePlan({
        associations: [
          { targetType: 'milestone', targetId: 'ph_1', relation: 'plans' },
        ],
      })
    )
    createIssuesWithType('First')
    expect(screen.getByLabelText('Milestone')).toHaveValue('ph_1')
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() =>
      expect(mocks.createWork).toHaveBeenCalledWith('prj_1', 'wpg_1', {
        action: 'create-issues',
        items: [{ title: 'First', typeKey: 'task' }],
        milestoneId: 'ph_1',
      })
    )
  })

  it('requires a deliberate milestone choice when several milestones are linked', async () => {
    renderForm(
      makePlan({
        associations: [
          { targetType: 'milestone', targetId: 'ph_1', relation: 'plans' },
          { targetType: 'milestone', targetId: 'ph_2', relation: 'plans' },
        ],
      })
    )
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'create-issues' },
    })
    fireEvent.change(
      screen.getByLabelText('Issue titles · one per line, up to 20'),
      { target: { value: 'First' } }
    )
    fireEvent.change(screen.getByLabelText('Work item type'), {
      target: { value: 'task' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    expect(
      await screen.findByText(
        'Choose one linked Milestone or explicitly select No Milestone.'
      )
    ).toBeInTheDocument()
    expect(mocks.createWork).not.toHaveBeenCalled()
  })

  it('creates a milestone with description and dates through the contract', async () => {
    renderForm()
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'create-milestone' },
    })
    fireEvent.change(screen.getByLabelText('Milestone'), {
      target: { value: 'Rich planning' },
    })
    fireEvent.change(screen.getByLabelText('Milestone key'), {
      target: { value: 'rich-planning-v1' },
    })
    fireEvent.change(screen.getByLabelText('Description (optional)'), {
      target: { value: 'Ship the milestone.' },
    })
    fireEvent.change(screen.getByLabelText('Start date (optional)'), {
      target: { value: '2026-10-01' },
    })
    fireEvent.change(screen.getByLabelText('Target date (optional)'), {
      target: { value: '2026-12-31' },
    })
    fireEvent.change(screen.getByLabelText('Owner (optional)'), {
      target: { value: 'usr_owner' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() =>
      expect(mocks.createWork).toHaveBeenCalledWith('prj_1', 'wpg_1', {
        action: 'create-milestone',
        name: 'Rich planning',
        key: 'rich-planning-v1',
        description: 'Ship the milestone.',
        startDate: Math.floor(
          new Date('2026-10-01T00:00:00Z').getTime() / 1000
        ),
        targetDate: Math.floor(
          new Date('2026-12-31T00:00:00Z').getTime() / 1000
        ),
        ownerUserId: 'usr_owner',
      })
    )
  })

  it('places created issues in the selected milestone and under a parent issue', async () => {
    renderForm()
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'create-issues' },
    })
    fireEvent.change(
      screen.getByLabelText('Issue titles · one per line, up to 20'),
      { target: { value: 'First' } }
    )
    fireEvent.change(screen.getByLabelText('Work item type'), {
      target: { value: 'feature' },
    })
    fireEvent.change(screen.getByLabelText('Milestone'), {
      target: { value: 'ph_1' },
    })
    fireEvent.change(screen.getByLabelText('Parent Issue (optional)'), {
      target: { value: 'one' },
    })
    mocks.searchIssues.mockResolvedValue(
      searchPage([{ id: 'iss_1', identifier: 'PROJ-1', title: 'Issue one' }])
    )
    fireEvent.change(screen.getByLabelText('Parent Issue (optional)'), {
      target: { value: 'Issue one' },
    })
    await chooseIssue('PROJ-1', 'Issue one')
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() =>
      expect(mocks.createWork).toHaveBeenCalledWith('prj_1', 'wpg_1', {
        action: 'create-issues',
        items: [{ title: 'First', typeKey: 'feature' }],
        milestoneId: 'ph_1',
        parentIssueId: 'iss_1',
      })
    )
  })

  it('sends the canonical revision action for an Plan', async () => {
    renderForm()
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'plan' },
    })
    expect(
      screen.getByText(
        'This creates a new canonical revision from this Plan. Existing Run pins keep their exact revision.'
      )
    ).toBeInTheDocument()
    mocks.searchIssues.mockResolvedValue(
      searchPage([{ id: 'iss_1', identifier: 'PROJ-1', title: 'Issue one' }])
    )
    fireEvent.change(screen.getByLabelText('Issue'), {
      target: { value: 'Issue one' },
    })
    await chooseIssue('PROJ-1', 'Issue one')
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() =>
      expect(mocks.createWork).toHaveBeenCalledWith('prj_1', 'wpg_1', {
        action: 'plan',
        issueId: 'iss_1',
      })
    )
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
  })

  it('keeps failed work saves visible without navigating', async () => {
    mocks.linksUpdate.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    mocks.searchIssues.mockResolvedValue(
      searchPage([{ id: 'iss_1', identifier: 'PROJ-1', title: 'Issue one' }])
    )
    renderForm()
    fireEvent.change(screen.getByLabelText('Issue'), {
      target: { value: 'Issue one' },
    })
    await chooseIssue('PROJ-1', 'Issue one')
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await screen.findByText('Try again later.')
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('labels milestones as milestones', () => {
    renderForm(undefined)
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'create-issues' },
    })
    expect(screen.getByLabelText('Milestone')).toBeInTheDocument()
    expect(screen.queryByLabelText('Phase')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'create-milestone' },
    })
    expect(screen.getByText('Milestone key')).toBeInTheDocument()
  })
})
