/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import type { Project, StatusUpdate } from '@876/projects/contracts'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  patch: vi.fn(),
  postUpdate: vi.fn(),
  publishUpdate: vi.fn(),
  deleteUpdate: vi.fn(),
  drilldown: vi.fn(),
  listComments: vi.fn(),
  refresh: vi.fn(),
  setLabels: vi.fn(),
  labelsList: vi.fn(),
}))

vi.mock('./project-client.js', () => ({
  projectOverviewClient: {
    patch: mocks.patch,
    postUpdate: mocks.postUpdate,
    publishUpdate: mocks.publishUpdate,
    deleteUpdate: mocks.deleteUpdate,
    drilldown: mocks.drilldown,
    listComments: mocks.listComments,
    setLabels: mocks.setLabels,
    movePin: vi.fn(),
    removePin: vi.fn(),
    pinLink: vi.fn(),
    pinRecord: vi.fn(),
  },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/components/ui/components/sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))
vi.mock('@/lib/client', () => ({ labelsClient: { list: mocks.labelsList } }))
vi.mock('@/components/ui/components/markdown', () => ({
  Markdown: ({ content }: { content: string }) => <div>{content}</div>,
}))

const { ProjectOverview } = await import('./project-overview.js')

const NOW = 1_800_000_000
const PROJECT = {
  id: 'prj_1',
  key: 'ALP',
  name: 'Alpha',
  description: 'First project',
  status: 'active',
  health: 'on-track',
  priority: 'medium',
  leadUserId: 'u1',
  leadMembershipId: null,
  startDate: null,
  targetDate: null,
  startDatePrecision: 'day',
  targetDatePrecision: 'day',
  revision: 3,
  memberCount: 2,
  customFields: [],
} as unknown as Project

const PROGRESS = {
  object: 'projects.project-progress',
  schemaVersion: 1,
  projectId: 'prj_1',
  generatedAt: NOW,
  work: {
    total: 4,
    completed: 1,
    started: 1,
    notStarted: 2,
    canceled: 0,
    countRatio: 0.25,
    estimate: { total: 0, completed: 0, unestimated: 4, ratio: null },
  },
  runs: { active: 1, completed: 0, failed: 0 },
  verification: {
    verified: 0,
    pending: 0,
    failed: 0,
    checks: { verified: 0, pending: 0, failed: 0, skipped: 0 },
    criteria: { verified: 0, pending: 0, failed: 0 },
  },
  documentation: { current: 0, pending: 0 },
}

const update = (over: Partial<StatusUpdate>): StatusUpdate =>
  ({
    id: 'upd_1',
    health: 'on-track',
    body: 'Shipping on schedule',
    contentFormat: 'markdown',
    source: 'manual',
    actor: null,
    authorUserId: 'u1',
    authorExecutionId: null,
    progress: null,
    publishedAt: NOW - 3600,
    editedAt: null,
    createdAt: NOW - 3600,
    ...over,
  }) as StatusUpdate

function renderOverview(
  props: Partial<React.ComponentProps<typeof ProjectOverview>> = {}
) {
  return render(
    <ProjectOverview
      project={PROJECT}
      canEdit
      memberLabels={{ u1: 'Ada', u2: 'Grace' }}
      teams={[]}
      labels={[]}
      updates={[]}
      drafts={[]}
      pins={[]}
      progress={PROGRESS as never}
      history={null}
      recentActivity={[]}
      activeIssues={[]}
      now={NOW}
      {...props}
    />
  )
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('inline edit and revision conflicts', () => {
  it('sends expectedRevision with the edit', async () => {
    mocks.patch.mockResolvedValue({
      data: { ...PROJECT, revision: 4 },
      error: null,
    })
    renderOverview()
    fireEvent.click(screen.getByRole('button', { name: 'Edit name' }))
    const input = screen.getByRole('textbox', { name: 'Project name' })
    fireEvent.change(input, { target: { value: 'Alpha 2' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith('prj_1', {
        name: 'Alpha 2',
        expectedRevision: 3,
      })
    )
  })

  it('keeps the draft on 409, shows what changed, and retries on the new revision', async () => {
    mocks.patch.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/project-revision-conflict', message: 'stale' },
    })
    const view = renderOverview()
    fireEvent.click(screen.getByRole('button', { name: 'Edit name' }))
    const input = screen.getByRole('textbox', { name: 'Project name' })
    fireEvent.change(input, { target: { value: 'My draft' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    const alert = await screen.findByText(/changed while you were editing/)
    expect(alert).toBeInTheDocument()
    expect(screen.getByText(/your draft/)).toHaveTextContent(
      'Name: your draft My draft, now Alpha'
    )
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveValue(
      'My draft'
    )
    expect(mocks.refresh).toHaveBeenCalled()

    // The server refresh delivers the new revision and name.
    view.rerender(
      <ProjectOverview
        project={{ ...PROJECT, name: 'Renamed elsewhere', revision: 5 }}
        canEdit
        memberLabels={{ u1: 'Ada' }}
        teams={[]}
        labels={[]}
        updates={[]}
        drafts={[]}
        pins={[]}
        progress={PROGRESS as never}
        history={null}
        recentActivity={[]}
        activeIssues={[]}
        now={NOW}
      />
    )
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveValue(
      'My draft'
    )
    mocks.patch.mockResolvedValueOnce({
      data: { ...PROJECT, revision: 6 },
      error: null,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Retry my change' }))
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenLastCalledWith('prj_1', {
        name: 'My draft',
        expectedRevision: 5,
      })
    )
  })
})

describe('permission gating', () => {
  it('renders no edit controls without canEdit', () => {
    renderOverview({
      canEdit: false,
      updates: [update({})],
      drafts: [update({ id: 'd1', source: 'agent-draft', publishedAt: null })],
    })
    expect(screen.queryByRole('button', { name: 'Edit name' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Status' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Change health' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Post update' })).toBeNull()
    expect(screen.queryByText('Publish')).toBeNull()
    expect(screen.queryByText('Agent drafts (1)')).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Complete Project anyway' })
    ).toBeNull()
  })
})

describe('blocked issues under Needs attention', () => {
  it('names the blocked issue count in words', () => {
    renderOverview({ blockedIssues: 3 })
    const panel = screen.getByRole('region', { name: 'Needs attention' })
    expect(within(panel).getByText('3 blocked issues.')).toBeInTheDocument()
  })

  it('uses the singular for one and shows nothing for none', () => {
    const view = renderOverview({ blockedIssues: 1 })
    expect(screen.getByText('1 blocked issue.')).toBeInTheDocument()
    view.unmount()
    renderOverview({ blockedIssues: 0 })
    expect(screen.queryByText(/blocked issue/)).toBeNull()
  })
})

describe('health through the composer', () => {
  it('opens the Update composer preselected and saves nothing until posting', async () => {
    mocks.postUpdate.mockResolvedValue({ data: update({}), error: null })
    renderOverview()
    fireEvent.change(screen.getByRole('combobox', { name: 'Change health' }), {
      target: { value: 'at-risk' },
    })
    expect(mocks.patch).not.toHaveBeenCalled()
    const form = screen.getByRole('form', { name: 'Post an update' })
    expect(within(form).getByRole('radio', { name: 'At risk' })).toBeChecked()
    fireEvent.change(within(form).getByRole('textbox'), {
      target: { value: 'Vendor slipped' },
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Post update' }))
    await waitFor(() =>
      expect(mocks.postUpdate).toHaveBeenCalledWith('prj_1', {
        health: 'at-risk',
        body: 'Vendor slipped',
        contentFormat: 'markdown',
      })
    )
    expect(mocks.patch).not.toHaveBeenCalled()
  })

  it('shows no-signal as "No update yet" and marks stale updates in words', () => {
    const { unmount } = renderOverview({
      project: { ...PROJECT, health: 'no-signal' } as Project,
    })
    expect(screen.getAllByText('No update yet').length).toBeGreaterThan(0)
    unmount()
    renderOverview({
      updates: [
        update({
          publishedAt: NOW - 30 * 86_400,
          createdAt: NOW - 30 * 86_400,
        }),
      ],
    })
    expect(screen.getByText(/Stale: updated 30 days ago/)).toBeInTheDocument()
  })
})

describe('updates, provenance and drafts', () => {
  it('shows agent provenance with the owner and publishes drafts for editors', async () => {
    mocks.publishUpdate.mockResolvedValue({ data: update({}), error: null })
    renderOverview({
      drafts: [
        update({
          id: 'd1',
          source: 'agent-draft',
          publishedAt: null,
          authorUserId: null,
          authorExecutionId: 'x1',
          actor: { kind: 'agent', label: 'Codex', ownerUserId: 'u2' },
        }),
      ],
    })
    const drafts = screen.getByRole('region', { name: 'Agent drafts' })
    expect(
      within(drafts).getByText('Written by Codex · Owner Grace')
    ).toBeInTheDocument()
    fireEvent.click(within(drafts).getByRole('button', { name: 'Publish' }))
    await waitFor(() =>
      expect(mocks.publishUpdate).toHaveBeenCalledWith('prj_1', 'd1')
    )
  })

  it('asks for confirmation before deleting an update', async () => {
    mocks.deleteUpdate.mockResolvedValue({ data: {}, error: null })
    renderOverview({ updates: [update({ editedAt: NOW - 10 })] })
    expect(screen.getByText(/Edited/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(mocks.deleteUpdate).not.toHaveBeenCalled()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete update' })
    )
    await waitFor(() =>
      expect(mocks.deleteUpdate).toHaveBeenCalledWith('prj_1', 'upd_1')
    )
  })
})

describe('progress', () => {
  it('labels the bar Work progress, has no overall number, and handles null ratios', () => {
    const { unmount } = renderOverview()
    expect(
      screen.getByRole('progressbar', { name: 'Work progress' })
    ).toHaveAttribute('aria-valuenow', '25')
    expect(screen.queryByText(/Project complete/i)).toBeNull()
    unmount()
    renderOverview({
      progress: {
        ...PROGRESS,
        work: {
          ...PROGRESS.work,
          total: 0,
          completed: 0,
          started: 0,
          notStarted: 0,
          countRatio: null,
        },
      } as never,
    })
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.getAllByText('Nothing to measure').length).toBeGreaterThan(0)
    expect(screen.queryByText('0%')).toBeNull()
  })

  it('opens a drilldown listing the underlying records', async () => {
    mocks.drilldown.mockResolvedValue({
      data: {
        count: 1,
        hasMore: false,
        items: [
          {
            kind: 'issue',
            id: 'ALP-1',
            label: 'ALP-1 Fix it',
            status: 'done',
            issueId: null,
            runId: null,
          },
        ],
      },
      error: null,
    })
    renderOverview()
    fireEvent.click(
      screen.getByRole('button', { name: '1 Completed, show records' })
    )
    expect(
      await screen.findByRole('link', { name: 'ALP-1 Fix it' })
    ).toHaveAttribute('href', '/issues/ALP-1')
    expect(mocks.drilldown).toHaveBeenCalledWith('prj_1', 'work', 'completed')
  })
})

describe('readiness', () => {
  it('never completes on its own and confirms "Complete Project anyway"', async () => {
    mocks.patch.mockResolvedValue({
      data: { ...PROJECT, status: 'completed', revision: 4 },
      error: null,
    })
    renderOverview()
    expect(mocks.patch).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: 'Complete Project anyway' })
    )
    expect(mocks.patch).not.toHaveBeenCalled()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Complete Project' })
    )
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith('prj_1', {
        status: 'completed',
        expectedRevision: 3,
      })
    )
  })
})

describe('mobile details sheet', () => {
  it('moves details into a sheet opened from a 44px trigger', async () => {
    renderOverview()
    const trigger = screen.getByRole('button', { name: 'Project details' })
    expect(trigger.className).toContain('min-h-11')
    fireEvent.click(trigger)
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByRole('combobox', { name: 'Priority' })
    ).toBeInTheDocument()
  })
})

describe('teams, members and label revisions', () => {
  it('renders inline Teams and members in project properties', () => {
    renderOverview({
      teams: [
        { teamId: 't1', key: 'ENG', name: 'Engineering', role: 'lead' },
        { teamId: 't2', key: 'DES', name: 'Design', role: 'contributor' },
      ],
      members: [
        { userId: 'u1', role: 'owner' },
        { userId: 'u2', role: 'contributor' },
      ],
      memberLabels: { u1: 'Ada Lovelace', u2: 'Grace Hopper' },
    })

    expect(screen.getByText(/Engineering \(ENG\)/)).toBeInTheDocument()
    expect(screen.getByText('Lead Team')).toBeInTheDocument()
    expect(screen.getByText(/Design \(DES\)/)).toBeInTheDocument()
    expect(screen.getByText('Contributor')).toBeInTheDocument()

    expect(screen.getAllByText(/Ada Lovelace/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/\(owner\)/)).toBeInTheDocument()
    expect(screen.getAllByText(/Grace Hopper/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/\(contributor\)/)).toBeInTheDocument()
  })

  it('sends expectedRevision when saving project labels and displays conflict error', async () => {
    mocks.labelsList.mockResolvedValue({
      data: {
        data: [
          { id: 'lbl_1', name: 'Frontend', color: 'blue' },
          { id: 'lbl_2', name: 'Backend', color: 'green' },
        ],
      },
      error: null,
    })
    mocks.setLabels.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/project-revision-conflict',
        message: 'Expected revision 3 but the current revision is 4.',
      },
    })

    renderOverview()

    fireEvent.click(screen.getByRole('button', { name: 'Edit labels' }))
    const checkbox = await screen.findByRole('checkbox', { name: 'Frontend' })
    fireEvent.click(checkbox)

    fireEvent.click(screen.getByRole('button', { name: 'Save labels' }))

    await waitFor(() => {
      expect(mocks.setLabels).toHaveBeenCalledWith('prj_1', ['lbl_1'], 3)
    })

    expect(
      await screen.findByText(
        'Expected revision 3 but the current revision is 4.'
      )
    ).toBeInTheDocument()
  })
})
