// @vitest-environment jsdom
import type { Issue } from '@876/projects/contracts'
import type { ListView } from '@876/projects/list-views'
import { decodeViewState, encodeFilterParam } from '@876/projects/views'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { viewListKey, type ServedRows } from '@/lib/views/view-list-request'
import { address, router } from '@/test/navigation'

const update = vi.hoisted(() => vi.fn())
vi.mock(
  'next/navigation',
  async () => (await import('@/test/navigation')).navigationModule
)
vi.mock('@/lib/client', () => ({
  issuesClient: { update, bulkUpdate: vi.fn() },
}))
vi.mock('./issue-list-data', () => ({}))

import { testIssue } from './issue-fixture'
import type { IssueListKind } from './issue-list-kinds'
import { IssuesViewScope } from './issues-context'
import { IssuesSection } from './issues-section'
import type { IssueListReference } from './load-issue-reference'
import type { IssuePage } from './load-issue-rows'

function setWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  })
}

const requests: URL[] = []
/** What the list's requests answer, by path. */
let rows: Issue[]
let groupCounts: { value: string | null; count: number }[]
let failRows: { code: string; message: string } | null

const reference: IssueListReference = {
  statuses: [
    { key: 'todo', label: 'To do' },
    { key: 'done', label: 'Done' },
  ],
  projects: [{ id: 'prj_1', name: 'Shop' }],
  members: [{ userId: 'usr_ana', label: 'Ana Brown' }],
  userLabels: { usr_ana: 'Ana Brown' },
  labels: [],
  currentUserId: 'usr_me',
  error: null,
}

function answer(url: URL): unknown {
  switch (url.pathname) {
    case '/api/issues':
      return { data: rows, has_more: false }
    case '/api/list-views/counts':
      return url.searchParams.has('group')
        ? {
            object: 'group_counts',
            group: url.searchParams.get('group'),
            data: groupCounts,
          }
        : { object: 'view_counts', data: [] }
    case '/api/list-views/fields':
      return {
        object: 'view_fields',
        data: [
          {
            id: 'status',
            label: 'Status',
            type: 'relation',
            filterable: true,
            groupable: true,
            group: 'Issue',
            options: reference.statuses.map(({ key, label }) => ({
              value: key,
              label,
            })),
          },
        ],
      }
    default:
      return { options: [], nextCursor: null }
  }
}

const rowRequests = () =>
  requests.filter((url) => url.pathname === '/api/issues')

beforeEach(() => {
  vi.clearAllMocks()
  setWidth(1280)
  requests.length = 0
  rows = [testIssue(1), testIssue(2), testIssue(3)]
  groupCounts = []
  failRows = null
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input, 'https://p.test')
    requests.push(url)
    const error = url.pathname === '/api/issues' ? failRows : null
    return Response.json(
      error ? { data: null, error } : { data: answer(url), error: null },
      { status: error ? 500 : 200 }
    )
  })
})
afterEach(() => {
  cleanup()
  setWidth(1280)
  vi.unstubAllGlobals()
})

function Page({
  kind = 'issues',
  savedViews = [],
  project,
  served = { key: null, rows: null },
}: {
  kind?: IssueListKind
  savedViews?: ListView[]
  project?: string
  served?: ServedRows<IssuePage>
}) {
  return (
    <IssuesViewScope
      kind={kind}
      basePath={project ? `/projects/${project}/issues` : '/issues'}
      scope={project ? { project } : undefined}
      reference={reference}
      views={{
        available: true,
        savedViews,
        preference: { defaultViewRef: null, favoriteViewRefs: [] },
      }}
    >
      <IssuesSection actions={[]} served={served} />
    </IssuesViewScope>
  )
}

async function open(query = '', props: Parameters<typeof Page>[0] = {}) {
  address.go(`/issues${query ? `?${query}` : ''}`)
  const view = await act(async () => render(<Page {...props} />))
  return view
}

const savedView = (changes: Partial<ListView> = {}): ListView =>
  ({
    object: 'projects.list-view',
    id: 'lv_1',
    resourceKey: 'projects.issues',
    projectId: null,
    ownerUserId: 'usr_me',
    ownerName: 'Me',
    name: 'Urgent bugs',
    description: '',
    definition: {
      filter: {
        logic: 'and',
        conditions: [
          { field: 'priority', operator: 'is-any-of', value: ['urgent'] },
        ],
      },
    },
    visibility: 'private',
    revision: 1,
    canEdit: true,
    canShare: true,
    createdAt: 1,
    updatedAt: 1,
    ...changes,
  }) as ListView

describe('standard views', () => {
  it.each([
    ['active', 'Active issues'],
    ['mine', 'My issues'],
    ['created', 'Created by me'],
    ['started', 'In progress issues'],
    ['completed', 'Completed issues'],
    ['canceled', 'Canceled issues'],
    ['all', 'All issues'],
  ])(
    '%s says what it shows and asks for just that view',
    async (id, heading) => {
      await open(`view=system:${id}`)
      expect(
        screen.getByRole('heading', { level: 1, name: new RegExp(heading) })
      ).toBeInTheDocument()
      await screen.findByText('Issue 1')
      const [request] = rowRequests()
      expect(Object.fromEntries(request!.searchParams)).toEqual({
        resource: 'projects.issues',
        view: `system:${id}`,
        limit: '20',
      })
    }
  )
})

describe('the first page', () => {
  it('uses the rows the server read and asks for none itself', async () => {
    const served: ServedRows<IssuePage> = {
      key: viewListKey({ view: 'system:active', limit: 20 }),
      rows: Promise.resolve({
        data: { data: [testIssue(9)], has_more: false },
        error: null,
      }),
    }
    const { rerender } = await open('', { served })
    expect(screen.getByText('Issue 9')).toBeInTheDocument()
    expect(rowRequests()).toHaveLength(0)

    // The page is rendered again after an edit: newer rows replace these.
    await act(async () =>
      rerender(
        <Page
          served={{
            key: served.key!,
            rows: Promise.resolve({
              data: {
                data: [testIssue(9, { title: 'Renamed' })],
                has_more: false,
              },
              error: null,
            }),
          }}
        />
      )
    )
    expect(await screen.findByText('Renamed')).toBeInTheDocument()
    expect(rowRequests()).toHaveLength(0)
  })

  it('says so when Issues cannot be read, and tries again', async () => {
    failRows = { code: 'projects/unavailable', message: 'Down' }
    await open()
    const retry = await screen.findByRole('button', {
      name: /try again|retry/i,
    })
    failRows = null
    await userEvent.click(retry)
    expect(await screen.findByText('Issue 1')).toBeInTheDocument()
  })

  it('offers to clear the filters when nothing matches', async () => {
    rows = []
    const filter = encodeFilterParam({
      logic: 'and',
      conditions: [{ field: 'blocked', operator: 'is', value: true }],
    })
    await open(new URLSearchParams({ view: 'system:all', filter }).toString())
    await userEvent.click(
      await screen.findByRole('button', { name: /clear filters/i })
    )
    expect(address.search.has('filter')).toBe(false)
  })

  it('stays in its project and keeps the project for the next Issue', async () => {
    await open('view=system:all', { project: 'prj_1' })
    const link = await screen.findByRole('link', { name: 'Issue 1' })
    expect(link.getAttribute('href')).toContain('c_project=prj_1')
    for (const url of requests.filter(
      (url) => !url.pathname.endsWith('fields')
    ))
      expect(url.searchParams.get('project')).toBe('prj_1')
  })
})

describe('rows', () => {
  it('selects with X, Shift and the arrows, Cmd+A and Escape', async () => {
    await open()
    const row = (await screen.findByText('PROJ-1')).closest('tr')!
    row.focus()
    await userEvent.keyboard('x')
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    await userEvent.keyboard('{Meta>}a{/Meta}')
    expect(screen.getByText('3 selected')).toBeInTheDocument()
    expect(
      screen.getByRole('toolbar', { name: 'Selected issue actions' })
    ).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByText(/selected$/)).toBeNull()
  })

  it('selects a range when the second box is shift-clicked', async () => {
    await open()
    await screen.findByText('Issue 1')
    const boxes = screen.getAllByRole('checkbox', { name: 'Select row' })
    await userEvent.click(boxes[0]!)
    // The box keeps the focus, so Space works on it again.
    expect(boxes[0]).toHaveFocus()
    fireEvent.click(boxes[2]!, { shiftKey: true })
    expect(await screen.findByText('3 selected')).toBeInTheDocument()
  })

  it('changes an Issue from the menu a right click opens', async () => {
    update.mockResolvedValue({
      data: testIssue(1, { revision: 1 }),
      error: null,
    })
    await open()
    fireEvent.contextMenu((await screen.findByText('PROJ-1')).closest('tr')!)
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Assign to me' })
    )
    expect(update).toHaveBeenCalledWith('PROJ-1', {
      assigneeUserId: 'usr_me',
      expectedRevision: 0,
    })
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
  })

  it('hides sub-issues with a condition the server runs', async () => {
    await open('view=system:all')
    await screen.findByText('Issue 1')
    await userEvent.click(screen.getByRole('button', { name: 'Sub-issues' }))
    await waitFor(() =>
      expect(
        decodeViewState(rowRequests().at(-1)!.searchParams, undefined).state
      ).toMatchObject({
        filter: {
          logic: 'and',
          conditions: [{ field: 'parent', operator: 'is-empty' }],
        },
      })
    )
  })
})

describe('groups and layouts', () => {
  it('shows every state with the count of all pages, empty ones too', async () => {
    rows = [testIssue(1)]
    groupCounts = [{ value: 'todo', count: 41 }]
    await open('view=system:all&group=status')
    expect(
      await screen.findByRole('button', { name: 'Status, To do, 41' })
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: 'Status, Done, 0' })
    ).toBeInTheDocument()
  })

  it('draws the same view as a list or a board', async () => {
    rows = [
      testIssue(1, { assigneeUserId: 'usr_ana' }),
      testIssue(2, { status: 'done' }),
    ]
    await open('view=system:all')
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(address.search.get('layout')).toBe('list')
    expect((await screen.findByText('Issue 1')).closest('li')).not.toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Board' }))
    await waitFor(() =>
      expect(rowRequests().at(-1)!.searchParams.get('limit')).toBe('100')
    )
    const done = await waitFor(() => {
      const column = document.querySelector<HTMLElement>('[data-state="done"]')
      expect(column).not.toBeNull()
      return column!
    })
    expect(within(done).getByText('Issue 2')).toBeInTheDocument()

    act(() => address.go(`${address.href}&group=assignee`))
    expect(
      await screen.findByRole('region', { name: 'Ana Brown' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('region', { name: 'Unassigned' })
    ).toBeInTheDocument()
  })

  it('opens as a board at /board', async () => {
    await open('', { kind: 'board' })
    await waitFor(() =>
      expect(document.querySelector('[data-state="todo"]')).not.toBeNull()
    )
    expect(rowRequests()[0]!.searchParams.get('limit')).toBe('100')
  })

  it('has two-line rows on a phone, with the Issue’s menu behind them', async () => {
    setWidth(390)
    await open()
    const row = (await screen.findByText('Issue 1')).closest('a')!
    expect(screen.queryByRole('table')).toBeNull()
    expect(rowRequests()[0]!.searchParams.get('limit')).toBe('30')
    fireEvent.keyDown(row, { key: 'ContextMenu' })
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'More actions' })
    )
    expect(
      await screen.findByRole('menuitem', { name: 'Assign to me' })
    ).toBeInTheDocument()
  })
})

describe('saved views', () => {
  it('opens a saved view by its address and its name', async () => {
    await open('view=saved:lv_1', { savedViews: [savedView()] })
    expect(
      screen.getByRole('heading', { level: 1, name: /Urgent bugs/ })
    ).toBeInTheDocument()
    await screen.findByText('Issue 1')
    // The server runs the view's own filter; the address adds nothing to it.
    expect(rowRequests()[0]!.searchParams.get('filter')).toBeNull()
  })

  it('asks where a view made in a project goes', async () => {
    await open('view=system:all&sort=priority', { project: 'prj_1' })
    await screen.findByText('Issue 1')
    await userEvent.click(screen.getByRole('button', { name: /All issues/ }))
    await userEvent.click(await screen.findByText(/New view/))
    const place = await screen.findByRole('combobox', {
      name: 'Save this view in',
    })
    expect(place).toHaveValue('project')
    await userEvent.selectOptions(place, 'workspace')
    expect(place).toHaveValue('workspace')
  })
})
