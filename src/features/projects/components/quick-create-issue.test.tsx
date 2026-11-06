/** @vitest-environment jsdom */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  create: vi.fn(),
  search: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
  usePathname: () => '/issues',
  useSearchParams: () => new URLSearchParams(''),
}))

vi.mock('@/lib/client', () => ({
  issuesClient: {
    create: mocks.create,
    search: mocks.search,
  },
}))

const { QuickCreateIssueHost } = await import('./quick-create-issue.js')
const { openQuickCreateIssue } = await import('@/lib/quick-create')

const options = {
  projects: [{ id: 'prj_1', name: 'Console' }],
  states: [
    { key: 'todo', name: 'To do', isDefault: true },
    { key: 'in-progress', name: 'In progress', isDefault: false },
  ],
  labels: [{ id: 'lbl_1', name: 'bug', color: '#ff0000' }],
  members: [{ userId: 'user_1', label: 'Raheem' }],
}

function renderHost(enabled = true) {
  return render(
    <QuickCreateIssueHost orgId="org_1" userId="user_1" enabled={enabled} />
  )
}

async function openDialog() {
  act(() => openQuickCreateIssue())
  return screen.findByLabelText('Issue title')
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: options }),
    })
  )
  mocks.create.mockResolvedValue({ data: { id: 'iss_1' }, error: null })
  mocks.search.mockResolvedValue({
    data: { results: [], hasMore: false, nextCursor: null },
    error: null,
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('QuickCreateIssueHost', () => {
  it('opens from the shortcut-registry event and creates on Enter', async () => {
    renderHost()

    // The `C` key is owned by the shortcut registry, which calls
    // openQuickCreateIssue(); the host only listens for that event.
    const title = await openDialog()
    fireEvent.change(title, { target: { value: 'Fix the login redirect' } })
    fireEvent.keyDown(title, { key: 'Enter' })

    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Fix the login redirect',
          priority: 'none',
          labelIds: [],
        })
      )
    )
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  })

  it('ignores c while typing in an input or editor', () => {
    render(
      <>
        <QuickCreateIssueHost
          orgId="org_1"
          userId="user_1"
          enabled
        />
        <input aria-label="Other field" />
      </>
    )

    fireEvent.keyDown(screen.getByLabelText('Other field'), { key: 'c' })

    expect(screen.queryByLabelText('Issue title')).toBeNull()
  })

  it('does not open when creation is not allowed', () => {
    renderHost(false)

    act(() => openQuickCreateIssue())

    expect(screen.queryByLabelText('Issue title')).toBeNull()
  })

  it('prefills project, status and assignee from context', async () => {
    renderHost()

    act(() =>
      openQuickCreateIssue({
        projectId: 'prj_1',
        status: 'todo',
        assigneeUserId: 'user_1',
      })
    )
    await screen.findByLabelText('Issue title')
    fireEvent.click(screen.getByText('Add details'))

    await screen.findByRole('option', { name: 'To do' })
    expect(screen.getByLabelText('Project')).toHaveValue('prj_1')
    expect(screen.getByLabelText('Status')).toHaveValue('todo')
    expect(screen.getByLabelText('Assignee')).toHaveValue('user_1')
  })

  it('restores a draft and discards it explicitly', async () => {
    const key = '876:issues:quick-create:org_1:user_1:|||'
    window.localStorage.setItem(
      key,
      JSON.stringify({
        title: 'Restored draft title',
        several: false,
        titles: '',
        status: '',
        priority: 'none',
        assigneeUserId: '',
        projectId: '',
        labelIds: [],
        dueDate: '',
        estimate: '',
        parentIssueId: '',
      })
    )

    renderHost()
    const title = await openDialog()

    expect(title).toHaveValue('Restored draft title')

    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }))

    expect(title).toHaveValue('')
    expect(window.localStorage.getItem(key)).toBeNull()
  })

  it('creates one issue per line in several mode', async () => {
    renderHost()
    await openDialog()

    fireEvent.click(screen.getByLabelText('Create several'))
    fireEvent.change(screen.getByLabelText('Issue titles'), {
      target: { value: 'First issue\nSecond issue\n\n' },
    })
    const submitButton = screen.getByRole('button', { name: 'Create issues' })
    fireEvent.submit(submitButton.closest('form')!)

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2))
    expect(mocks.create.mock.calls.map((call) => call[0].title)).toEqual([
      'First issue',
      'Second issue',
    ])
  })

  it('shows up to five duplicate suggestions while typing a title', async () => {
    mocks.search.mockResolvedValue({
      data: {
        results: [
          {
            id: 'iss_1',
            identifier: 'PROJ-1',
            title: 'Login redirect fails',
            stateCategory: 'todo',
            stateName: 'To do',
            projectKey: 'PROJ',
          },
        ],
        hasMore: false,
        nextCursor: null,
      },
      error: null,
    })

    renderHost()
    const title = await openDialog()
    fireEvent.change(title, { target: { value: 'Login' } })

    expect(
      await screen.findByText('PROJ-1 · Login redirect fails')
    ).toBeInTheDocument()
    expect(mocks.search).toHaveBeenCalledWith(
      { q: 'Login' },
      expect.any(AbortSignal)
    )
  })

  it('updates the status picker with Team states when a Project is selected', async () => {
    const defaultStates = [
      { key: 'todo', name: 'To do', isDefault: true },
      { key: 'done', name: 'Done', isDefault: false },
    ]
    const teamStates = [
      { key: 'triage', name: 'Triage', isDefault: true },
      { key: 'in_review', name: 'In Review', isDefault: false },
      { key: 'shipped', name: 'Shipped', isDefault: false },
    ]

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('projectId=prj_team')) {
          return {
            ok: true,
            json: async () => ({
              data: {
                ...options,
                projects: [
                  { id: 'prj_1', name: 'Console' },
                  { id: 'prj_team', name: 'Platform Core' },
                ],
                teamId: 'team_platform',
                states: teamStates,
              },
            }),
          }
        }
        return {
          ok: true,
          json: async () => ({
            data: {
              ...options,
              projects: [
                { id: 'prj_1', name: 'Console' },
                { id: 'prj_team', name: 'Platform Core' },
              ],
              teamId: null,
              states: defaultStates,
            },
          }),
        }
      })
    )

    renderHost()
    await openDialog()
    fireEvent.click(screen.getByText('Add details'))

    // Initially shows default states
    await screen.findByRole('option', { name: 'To do' })
    expect(screen.queryByRole('option', { name: 'Triage' })).toBeNull()

    // Select the project with team states
    fireEvent.change(screen.getByLabelText('Project'), {
      target: { value: 'prj_team' },
    })

    // Picker now shows the Team states
    await screen.findByRole('option', { name: 'Triage' })
    expect(screen.getByRole('option', { name: 'In Review' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Shipped' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'To do' })).toBeNull()
  })
})
