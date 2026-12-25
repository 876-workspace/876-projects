// @vitest-environment jsdom
import type { ReactElement } from 'react'
import type { ListRows } from '@876/projects/contracts'
import type { ListScope } from '@876/projects/list-views'
import { RESOURCE_VIEWS } from '@876/projects/views'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { address, router } from '@/test/navigation'

const taskLists = vi.hoisted(() => ({
  reorder: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
}))
vi.mock(
  'next/navigation',
  async () => (await import('@/test/navigation')).navigationModule
)
vi.mock('@/lib/client', () => ({
  taskListsClient: taskLists,
  labelsClient: { update: vi.fn() },
}))

import { CyclesList } from './cycles-list'
import { GoalsList } from './goals-list'
import { InitiativesList } from './initiatives-list'
import { LabelsList } from './labels-list'
import { ListViewScope } from './list-context'
import { LIST_ROWS } from './list-fixtures'
import { ProjectsList } from './projects-list'
import { TaskListsList } from './task-lists-list'
import { TeamsList } from './teams-list'
import { UpdatesList } from './updates-list'

const unread = { key: null, rows: null } as const
const LISTS: { [Key in keyof ListRows]: () => ReactElement } = {
  'projects.projects': () => <ProjectsList served={unread} actions={[]} />,
  'projects.goals': () => <GoalsList served={unread} actions={[]} />,
  'projects.initiatives': () => (
    <InitiativesList served={unread} actions={[]} />
  ),
  'projects.cycles': () => <CyclesList served={unread} />,
  'projects.labels': () => (
    <LabelsList served={unread} actions={[]} groups={null} />
  ),
  'projects.teams': () => <TeamsList served={unread} />,
  'projects.task-lists': () => (
    <TaskListsList
      projectId="prj_1"
      served={unread}
      actions={[]}
      order={['tsl_0', 'tsl_1', 'tsl_2']}
    />
  ),
  'projects.updates': () => <UpdatesList served={unread} />,
}
const KEYS = Object.keys(LISTS) as (keyof ListRows)[]

const requests: URL[] = []
let rows: unknown[] | null

function setWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  requests.length = 0
  rows = null
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input, 'https://p.test')
    requests.push(url)
    const resource = url.searchParams.get('resource') as keyof ListRows
    const data =
      url.pathname === '/api/list-views/rows'
        ? { data: rows ?? [LIST_ROWS[resource]], has_more: false }
        : url.pathname === '/api/list-views/fields'
          ? { object: 'view_fields', data: [] }
          : url.pathname === '/api/list-views/counts'
            ? { object: 'view_counts', data: [] }
            : { options: [], nextCursor: null }
    return Response.json({ data, error: null })
  })
})
afterEach(() => {
  cleanup()
  setWidth(1280)
  vi.unstubAllGlobals()
})

function show(
  resource: keyof ListRows,
  {
    width = 1280,
    query = '',
    canEdit = true,
    scope = {},
  }: {
    width?: number
    query?: string
    canEdit?: boolean
    scope?: ListScope
  } = {}
) {
  setWidth(width)
  address.go(`/list${query}`)
  const List = LISTS[resource]
  return render(
    <ListViewScope
      resource={resource}
      basePath="/list"
      scope={scope}
      views={{ available: false }}
      canEdit={canEdit}
      people={{ usr_ana: 'Ana Brown' }}
      avatars={{}}
      peopleError={null}
    >
      <List />
    </ListViewScope>
  )
}

const rowRequests = () =>
  requests.filter(({ pathname }) => pathname === '/api/list-views/rows')
const nameOf = (resource: keyof ListRows) => {
  const row = LIST_ROWS[resource]
  return 'subjectName' in row ? row.subjectName : row.name
}
/** No visible text names a record by its ID. */
const expectNoIds = () =>
  expect(document.body.textContent).not.toMatch(
    /\b(usr|prj|tem|gol|ini|cyc|lbl|tsl|upd)_/
  )

describe('planning lists', () => {
  it.each(KEYS)('%s draws every column its views can show', async (key) => {
    const { columns } = RESOURCE_VIEWS[key]!
    show(key, { query: `?columns=${columns.map(({ id }) => id).join(',')}` })
    const table = await screen.findByRole('table')
    expect(
      within(table).getAllByText(nameOf(key), { exact: false }).length
    ).toBeGreaterThan(0)
    for (const { label } of columns)
      expect(
        within(table).getByRole('columnheader', { name: new RegExp(label) })
      ).toBeInTheDocument()
    expectNoIds()
  })

  it.each(KEYS)('%s has rows for a phone and no table', async (key) => {
    show(key, { width: 390 })
    expect(
      await screen.findByText(nameOf(key), { exact: false })
    ).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expectNoIds()
  })

  it('asks for the rows of its own record only', async () => {
    show('projects.cycles', { scope: { team: 'tem_1' } })
    await screen.findByRole('table')
    expect(rowRequests()[0]!.searchParams.get('team')).toBe('tem_1')
  })

  it('says that a record exists without naming one the person may not read', async () => {
    show('projects.cycles')
    const table = await screen.findByRole('table')
    expect(within(table).getByText('Private project')).toBeInTheDocument()
  })

  it('names a person who left, never by ID', async () => {
    show('projects.initiatives')
    expect(await screen.findByText('Former member')).toBeInTheDocument()
  })

  it('offers the Drafts view only to people who can write updates', async () => {
    const user = userEvent.setup()
    const open = async (canEdit: boolean) => {
      show('projects.updates', { canEdit })
      await screen.findByRole('table')
      await user.click(screen.getByRole('button', { name: /All updates/ }))
      return screen.findByText('Published updates')
    }
    await open(false)
    expect(screen.queryByText('Draft updates')).not.toBeInTheDocument()
    cleanup()
    await open(true)
    expect(screen.getByText('Draft updates')).toBeInTheDocument()
  })

  it('draws Projects as cards and on a timeline', async () => {
    show('projects.projects', { query: '?layout=gallery' })
    const link = await screen.findByRole('link', { name: 'Harbour site' })
    expect(link).toHaveAttribute('href', '/projects/prj_1')
    expect(screen.getByText('At risk')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    cleanup()
    show('projects.projects', { query: '?layout=timeline' })
    expect(
      await screen.findByText('Jan 1, 2026 to Mar 1, 2026')
    ).toBeInTheDocument()
  })

  it('moves a task list within the whole order, and only in that order', async () => {
    taskLists.reorder.mockResolvedValue({ data: {}, error: null })
    const user = userEvent.setup()
    show('projects.task-lists')
    await user.click(await screen.findByRole('button', { name: 'Row actions' }))
    await user.click(await screen.findByText('Move up'))
    expect(taskLists.reorder).toHaveBeenCalledWith('prj_1', [
      'tsl_1',
      'tsl_0',
      'tsl_2',
    ])
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    cleanup()
    show('projects.task-lists', { query: '?sort=name' })
    fireEvent.click(await screen.findByRole('button', { name: 'Row actions' }))
    expect(await screen.findByText('Archive')).toBeInTheDocument()
    expect(screen.queryByText('Move up')).not.toBeInTheDocument()
  })

  it('tells an empty list from a filter that matches nothing', async () => {
    rows = []
    show('projects.goals')
    expect(await screen.findByText('No goals yet')).toBeInTheDocument()
    cleanup()
    show('projects.goals', { query: '?q=nothing' })
    expect(await screen.findByText('No goals match')).toBeInTheDocument()
  })
})
