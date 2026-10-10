import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Plan } from '@876/projects/contracts'
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  retrieve: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/plans', () => ({
  plansClient: {
    create: mocks.create,
    update: mocks.update,
    retrieve: mocks.retrieve,
  },
}))
import { PlanForm } from './plan-form'
import { draftKey, type DraftScope } from '../drafts'

const draftScope: DraftScope = {
  tenantId: 'org_1',
  userId: 'usr_1',
  projectId: 'prj_1',
  pageId: 'wpg_1',
  kind: 'plan',
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  mocks.create.mockResolvedValue({ data: { id: 'wpg_1' }, error: null })
  mocks.update.mockResolvedValue({ data: { id: 'wpg_1' }, error: null })
  mocks.retrieve.mockResolvedValue({ data: null, error: null })
})

function existingPlan(): Plan {
  return {
    object: 'projects.plan',
    id: 'wpg_1',
    projectId: 'prj_1',
    title: 'Intent',
    kind: 'exploration',
    status: 'draft',
    summary: 'Why this exists',
    format: 'markdown',
    webUrl: 'https://example.test/projects/prj_1/plans/wpg_1',
    updatedAt: 1700000000,
    currentRevision: 3,
    page: {
      object: 'projects.wiki-page',
      id: 'wpg_1',
      tenantId: 'org_1',
      projectId: 'prj_1',
      slug: 'intent',
      title: 'Intent',
      body: 'Design before work',
      parentPageId: null,
      issueId: null,
      implementationRunId: null,
      kind: null,
      implementationPlanStatus: null,
      implementationPlanSourceRef: null,
      implementationPlanSummary: null,
      revisionCount: 3,
      authorUserId: 'usr_1',
      authorExecutionId: null,
      createdAt: 1700000000,
      updatedAt: 1700000000,
    },
    associations: [],
    pinnedRuns: [],
  }
}
describe('Plan editor', () => {
  it('saves only on explicit submit and navigates to the Plan', async () => {
    render(<PlanForm projectId="prj_1" />)
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Intent' },
    })
    fireEvent.change(screen.getByLabelText('Plan body'), {
      target: { value: 'Design before work' },
    })
    fireEvent.change(screen.getByLabelText('Plan type'), {
      target: { value: 'phase-plan' },
    })
    expect(mocks.create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith('prj_1', {
        title: 'Intent',
        body: 'Design before work',
        summary: null,
        kind: 'phase-plan',
      })
    )
    expect(mocks.push).toHaveBeenCalledWith('/projects/prj_1/plans/wpg_1')
  })
  it('keeps failed saves visible without navigating', async () => {
    mocks.create.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    render(<PlanForm projectId="prj_1" />)
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Intent' },
    })
    fireEvent.change(screen.getByLabelText('Plan body'), {
      target: { value: 'Design' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await screen.findByText('Try again later.')
    expect(mocks.push).not.toHaveBeenCalled()
  })
  it('prefills the existing plan and updates it with a strict payload', async () => {
    render(<PlanForm projectId="prj_1" plan={existingPlan()} />)
    expect(screen.getByLabelText('Title')).toHaveValue('Intent')
    expect(screen.getByLabelText('Plan body')).toHaveValue('Design before work')
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Sharper intent' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('prj_1', 'wpg_1', {
        title: 'Sharper intent',
        body: 'Design before work',
        summary: 'Why this exists',
        kind: 'exploration',
      })
    )
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.push).toHaveBeenCalledWith('/projects/prj_1/plans/wpg_1')
  })
  it('keeps failed updates visible without navigating', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    render(<PlanForm projectId="prj_1" plan={existingPlan()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await screen.findByText('Try again later.')
    expect(mocks.push).not.toHaveBeenCalled()
  })
  it('sends the revision token the writer read', async () => {
    const plan = existingPlan()
    plan.page.currentRevisionId = 'rev_7'
    render(<PlanForm projectId="prj_1" plan={plan} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith(
        'prj_1',
        'wpg_1',
        expect.objectContaining({ expectedRevisionId: 'rev_7' })
      )
    )
  })
  it('edits stored rich documents and saves canonical content', async () => {
    const user = userEvent.setup()
    const plan = existingPlan()
    plan.page.contentFormat = 'richdoc'
    plan.page.content = {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_p1',
          type: 'paragraph',
          data: { content: [{ type: 'text', text: 'Rich intent' }] },
        },
      ],
    }
    plan.page.currentRevisionId = 'rev_7'
    render(<PlanForm projectId="prj_1" plan={plan} members={[]} />)
    const editor = (await screen.findByLabelText('Plan body')) as HTMLElement
    await user.click(editor)
    await user.type(editor, '!')
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalled())
    const input = mocks.update.mock.calls[0]?.[2] as Record<string, unknown>
    expect(input.contentFormat).toBe('richdoc')
    const serialized = JSON.stringify(input.content)
    expect(serialized).toContain('Rich intent')
    expect(serialized).toContain('!')
    expect(input).not.toHaveProperty('body')
    expect(input.expectedRevisionId).toBe('rev_7')
  })
  it('merges deliberately after a stale plan write', async () => {
    mocks.update.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/wiki-revision-conflict',
        message: 'Stale.',
        details: { expectedRevisionId: 'rev_3', currentRevisionId: 'rev_4' },
      },
    })
    const plan = existingPlan()
    plan.page.currentRevisionId = 'rev_3'
    const server = existingPlan()
    server.title = 'Server intent'
    server.page.body = 'Server body\n'
    server.page.currentRevisionId = 'rev_4'
    mocks.retrieve.mockResolvedValue({ data: server, error: null })
    render(<PlanForm projectId="prj_1" plan={plan} draftScope={draftScope} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await screen.findByText('Someone else saved first.')
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Keep mine and retry with the latest token',
      })
    )
    await screen.findByText(/Token updated to the latest revision/)
    mocks.update.mockResolvedValue({ data: { id: 'wpg_1' }, error: null })
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(2))
    const retry = mocks.update.mock.calls[1]?.[2] as Record<string, unknown>
    expect(retry.expectedRevisionId).toBe('rev_4')
    expect(retry.body).toBe('Design before work')
  })

  it('restores a seeded plan draft and clears it on success', async () => {
    window.localStorage.setItem(
      draftKey(draftScope),
      JSON.stringify({
        version: 1,
        baseRevisionId: null,
        title: 'Draft intent',
        summary: 'Draft summary',
        value: { contentFormat: 'markdown', body: 'Draft body' },
        savedAt: 1700000000000,
      })
    )
    render(<PlanForm projectId="prj_1" draftScope={draftScope} />)
    fireEvent.click(screen.getByRole('button', { name: 'Restore draft' }))
    expect(screen.getByLabelText('Title')).toHaveValue('Draft intent')
    expect(screen.getByLabelText('Summary')).toHaveValue('Draft summary')
    expect(screen.getByLabelText('Plan body')).toHaveValue('Draft body')
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(window.localStorage.getItem(draftKey(draftScope))).toBeNull()
  })

  it('converts Markdown to rich on explicit action before save', async () => {
    const user = userEvent.setup()
    render(<PlanForm projectId="prj_1" />)
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Intent' },
    })
    fireEvent.change(screen.getByLabelText('Plan body'), {
      target: { value: '# Intent\n' },
    })
    await user.click(
      screen.getByRole('button', { name: 'Convert to rich document' })
    )
    await screen.findByLabelText('Plan body')
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    const input = mocks.create.mock.calls[0]?.[1] as Record<string, unknown>
    expect(input.contentFormat).toBe('richdoc')
    expect(
      (input.content as { blocks: { type: string }[] }).blocks[0]?.type
    ).toBe('heading')
  })
})
