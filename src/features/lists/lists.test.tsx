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
const markChangeReviewed = vi.hoisted(() => vi.fn())
const reviewDecision = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client', () => ({
  taskListsClient: taskLists,
  labelsClient: { update: vi.fn() },
  client: { dailyReview: { markChangeReviewed } },
}))
vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: { reviewDecision },
}))

import { AiModelsList } from './ai-models-list'
import { CyclesList } from './cycles-list'
import { DecisionsList } from './decisions-list'
import { GoalsList } from './goals-list'
import { InitiativesList } from './initiatives-list'
import { LabelsList } from './labels-list'
import { ListViewScope } from './list-context'
import { LIST_ROWS } from './list-fixtures'
import { PlansList } from './plans-list'
import { ProjectsList } from './projects-list'
import { ReleasesList } from './releases-list'
import { ReportsList } from './reports-list'
import { ReviewsList } from './reviews-list'
import { RunsList } from './runs-list'
import { TaskListsList } from './task-lists-list'
import { TeamsList } from './teams-list'
import { UpdatesList } from './updates-list'
import { VerificationList } from './verification-list'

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
  'projects.runs': () => <RunsList served={unread} />,
  'projects.plans': () => <PlansList served={unread} actions={[]} />,
  'projects.execution-reports': () => <ReportsList served={unread} />,
  'projects.decisions': () => (
    <DecisionsList projectId="prj_1" served={unread} mayReview />
  ),
  'projects.releases': () => <ReleasesList served={unread} />,
  'projects.reviews': () => (
    <ReviewsList served={unread} basePath="/review" canMaintain />
  ),
  'projects.verification': () => <VerificationList served={unread} />,
  'projects.ai-models': () => <AiModelsList served={unread} />,
}
const KEYS = Object.keys(LISTS) as (keyof ListRows)[]

const requests: URL[] = []
let rows: unknown[] | null
/** What the open rows answer when they are read again. */
let newer: unknown[] | null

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
  newer = null
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input, 'https://p.test')
    requests.push(url)
    const resource = url.searchParams.get('resource') as keyof ListRows
    const data =
      url.pathname === '/api/list-views/rows'
        ? {
            data: (url.searchParams.has('ids') ? newer : null) ??
              rows ?? [LIST_ROWS[resource]],
            has_more: false,
          }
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
  if ('subjectName' in row) return row.subjectName
  if ('model' in row) return row.model.name
  if ('version' in row) return row.version
  if ('title' in row) return row.title
  return 'risk' in row ? row.summary : row.name
}
/** No visible text names a record by its ID. */
const expectNoIds = () =>
  expect(document.body.textContent).not.toMatch(
    /\b(usr|prj|tem|gol|ini|cyc|lbl|tsl|upd|run|pln|rep|exe|dec|rel|rlu|bhc|ent|ver|iss|aim)_/
  )

describe('lists on views', () => {
  it.each(KEYS)('%s draws every column its views can show', async (key) => {
    const { columns } = RESOURCE_VIEWS[key]!
    show(key, { query: `?columns=${columns.map(({ id }) => id).join(',')}` })
    const table = await screen.findByRole('table')
    expect(
      within(table).getAllByText(nameOf(key), { exact: false }).length
    ).toBeGreaterThan(0)
    for (const { label } of columns)
      expect(
        within(table).getAllByRole('columnheader', { name: new RegExp(label) })
          .length
      ).toBeGreaterThan(0)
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

  it('keeps open runs current without moving a row or closing a menu', async () => {
    const run = LIST_ROWS['projects.runs']
    const other = { ...run, id: 'run_2', title: 'Finished', status: 'failed' }
    rows = [run, other]
    const user = userEvent.setup()
    show('projects.runs')
    const table = await screen.findByRole('table')
    await user.click(
      within(table).getByRole('button', { name: 'Status column menu' })
    )
    const menu = await screen.findByRole('menu')

    newer = [{ ...run, title: 'Renamed while it ran', status: 'completed' }]
    fireEvent.focus(window)
    expect(await within(table).findByText('Completed')).toBeInTheDocument()
    const [, first, second] = within(table).getAllByRole('row', {
      hidden: true,
    })
    expect(first).toHaveTextContent('Renamed while it ran')
    expect(second).toHaveTextContent('Finished')
    expect(menu).toBeInTheDocument()

    // Only the run that was still open was read again.
    const read = rowRequests().filter(({ searchParams }) =>
      searchParams.has('ids')
    )
    expect(new Set(read.map((url) => url.searchParams.get('ids')))).toEqual(
      new Set(['run_1'])
    )
  })

  it('accepts a decision with a note and leaves Git decisions alone', async () => {
    reviewDecision.mockResolvedValue({ data: {}, error: null })
    const decision = LIST_ROWS['projects.decisions']
    rows = [
      decision,
      { ...decision, id: 'dec_2', title: 'In Git', provenance: 'git' },
    ]
    const user = userEvent.setup()
    show('projects.decisions')
    const menus = await screen.findAllByRole('button', { name: 'Row actions' })
    expect(menus).toHaveLength(1)
    await user.click(menus[0]!)
    await user.click(await screen.findByText('Review decision'))
    await user.type(await screen.findByLabelText('Note (optional)'), 'Agreed')
    await user.click(screen.getByRole('button', { name: 'Accept' }))
    expect(reviewDecision).toHaveBeenCalledWith('dec_1', {
      status: 'accepted',
      note: 'Agreed',
    })
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
  })

  it('marks the selected changes as reviewed, and only those still open', async () => {
    markChangeReviewed.mockResolvedValue({ data: {}, error: null })
    const change = LIST_ROWS['projects.reviews']
    rows = [change, { ...change, id: 'bhc_2', reviewedAt: 1_767_225_600 }]
    const user = userEvent.setup()
    show('projects.reviews')
    await user.click(
      await screen.findByRole('checkbox', { name: /select all/i })
    )
    const bar = await screen.findByRole('toolbar', { name: 'Selected rows' })
    await user.click(within(bar).getByRole('button', { name: 'Mark reviewed' }))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(markChangeReviewed.mock.calls).toEqual([['prj_1', 'bhc_1']])
  })

  it('tells an empty list from a filter that matches nothing', async () => {
    rows = []
    show('projects.runs')
    expect(await screen.findByText('No runs yet')).toBeInTheDocument()
    cleanup()
    show('projects.goals', { query: '?q=nothing' })
    expect(await screen.findByText('No goals match')).toBeInTheDocument()
  })

  it('does not call a default view that leaves records out empty', async () => {
    rows = []
    const user = userEvent.setup()
    show('projects.plans')
    expect(await screen.findByText('No active plans')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'All plans' }))
    expect(router.replace.mock.calls.concat(router.push.mock.calls)).toEqual(
      expect.arrayContaining([
        expect.arrayContaining([expect.stringContaining('view=system%3Aall')]),
      ])
    )
  })

  it('blames a filter that cannot be read, under the view in the address', async () => {
    show('projects.goals', { query: '?view=system%3Aall&filter=broken' })
    expect(
      await screen.findByText('This filter is not valid')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'All goals, change view' })
    ).toBeInTheDocument()
    expect(rowRequests()).toHaveLength(0)
  })
})
