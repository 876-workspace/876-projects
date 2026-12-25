// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { encodeFilterParam } from '@876/projects/views'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { router } from '@/test/navigation'

const time = vi.hoisted(() => ({
  createEntry: vi.fn(),
  updateEntry: vi.fn(),
  deleteEntry: vi.fn(),
  approveTimesheet: vi.fn(),
  rejectTimesheet: vi.fn(),
}))
const markRead = vi.hoisted(() => vi.fn())
const request = vi.hoisted(() => vi.fn())
const customers = vi.hoisted(() => ({
  addEngagement: vi.fn(),
  moveAgreement: vi.fn(),
  recordDecision: vi.fn(),
}))
vi.mock(
  'next/navigation',
  async () => (await import('@/test/navigation')).navigationModule
)
vi.mock('@/lib/client/time', () => ({ timeClient: time }))
vi.mock('@/lib/client/notifications', () => ({
  notificationsClient: { markRead },
}))
vi.mock('@/lib/client/request', async (original) => ({
  request: (input: string, init?: RequestInit) =>
    init?.method === 'POST'
      ? request(input, JSON.parse(String(init.body)))
      : original<typeof import('@/lib/client/request')>().then((actual) =>
          actual.request(input, init)
        ),
}))
vi.mock('@/features/customers/data/list-actions', () => customers)

import { LIST_ROWS, TICKET } from './list-fixtures'
import { serveLists, server, showList } from './show-list'

serveLists()

const done = { data: {}, error: null }
const rowMenu = async (index = 0) => {
  const menus = await screen.findAllByRole('button', { name: 'Row actions' })
  await userEvent.click(menus[index]!)
}

describe('custom module lists', () => {
  const MODULE = 'projects.module.tickets'

  it('reads each kind of field in words, never as stored', async () => {
    showList(MODULE)
    const table = await screen.findByRole('table')
    expect(within(table).getByText('Feb 3, 2026')).toBeInTheDocument()
    expect(within(table).getByText('By mail')).toBeInTheDocument()
    expect(within(table).getByText('Ana Brown')).toBeInTheDocument()
    expect(within(table).getByText('Yes')).toBeInTheDocument()
    expect(
      within(table).getByRole('link', { name: 'Broken scanner' })
    ).toHaveAttribute('href', '/m/tickets/rec_1')
  })

  it('keeps a lane for each status, and one for a status that is gone', async () => {
    server.rows = [TICKET, { ...TICKET, id: 'rec_2', statusKey: 'gone' }]
    showList(MODULE, { query: '?layout=board' })
    const lane = (await screen.findByText('Open', { selector: 'h3' })).closest(
      'section'
    )!
    expect(within(lane).getAllByRole('article')).toHaveLength(1)
    expect(
      screen.getByText('Solved', { selector: 'h3' }).closest('section')
    ).toHaveTextContent('0')
    expect(
      screen.getByText('Other status', { selector: 'h3' })
    ).toBeInTheDocument()
  })

  it('puts records on the calendar by the date the view shows', async () => {
    showList(MODULE, { query: '?layout=calendar' })
    expect(await screen.findByText('February 2026')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Broken scanner' }).closest('td')
    ).toHaveTextContent(/^3/)
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByText('March 2026')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Broken scanner' })).toBeNull()
  })

  it('asks to repair a filter on a field the module no longer has', async () => {
    showList(MODULE, {
      query: `?filter=${encodeURIComponent(
        encodeFilterParam({
          logic: 'and',
          conditions: [{ field: 'f_gone', operator: 'contains', value: 'x' }],
        })
      )}`,
    })
    expect(
      await screen.findByText('This filter is not valid')
    ).toBeInTheDocument()
    expect(screen.queryByText('Broken scanner')).not.toBeInTheDocument()
  })
})

describe('triage', () => {
  it('moves by keyboard and acts on the issue in focus', async () => {
    request.mockResolvedValue(done)
    const issue = LIST_ROWS['projects.triage']
    server.rows = [
      issue,
      { ...issue, id: 'iss_10', identifier: 'WEB-10', title: 'Second' },
    ]
    showList('projects.triage')
    const second = await screen.findByRole('link', { name: 'Second' })
    second.focus()
    fireEvent.keyDown(second, { key: '1' })
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/api/teams/tem_1/triage/iss_10/accept',
        {}
      )
    )
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
  })

  it('declines only with a reason, and keeps what failed on screen', async () => {
    request.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Already triaged.' },
    })
    showList('projects.triage')
    await rowMenu()
    await userEvent.click(await screen.findByText('Decline…'))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Decline' })
    )
    expect(
      await within(dialog).findByText(/Enter a reason/)
    ).toBeInTheDocument()
    expect(request).not.toHaveBeenCalled()

    const reason = within(dialog).getByLabelText(/Reason/)
    await userEvent.type(reason, 'Not ours')
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Decline' })
    )
    expect(await within(dialog).findByText('Already triaged.')).toBeVisible()
    expect(reason).toHaveValue('Not ours')
    expect(router.refresh).not.toHaveBeenCalled()
  })
})

describe('time', () => {
  it('adds up every entry of the view, not the page', async () => {
    server.totals = {
      totalMinutes: 605,
      billableMinutes: 90,
      nonBillableMinutes: 515,
      entryCount: 41,
    }
    showList('projects.time-entries')
    const table = await screen.findByRole('table')
    expect(within(table).getByText('41 entries')).toBeInTheDocument()
    expect(within(table).getByText('10:05')).toBeInTheDocument()
  })

  it('changes only the person’s own time, and none that is on a sent timesheet', async () => {
    const entry = LIST_ROWS['projects.time-entries']
    server.rows = [
      { ...entry, id: 'tte_other', userId: 'usr_me' },
      { ...entry, id: 'tte_sent', approvalStatus: 'submitted' },
    ]
    showList('projects.time-entries')
    await rowMenu()
    expect(
      (await screen.findAllByRole('menuitem')).map(
        ({ textContent }) => textContent
      )
    ).toEqual(['Duplicate'])
  })

  it('saves an entry as it was typed', async () => {
    time.updateEntry.mockResolvedValue(done)
    showList('projects.time-entries')
    await rowMenu()
    await userEvent.click(await screen.findByText('Edit'))
    const dialog = await screen.findByRole('dialog')
    const end = within(dialog).getByLabelText('End (UTC)')
    fireEvent.change(end, { target: { value: '11:00' } })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(time.updateEntry).toHaveBeenCalledWith('tte_1', {
      projectId: 'prj_1',
      startedAt: 1_767_258_000,
      endedAt: Date.UTC(2026, 0, 1, 11) / 1000,
      note: 'Pairing',
    })
  })

  it('approves the selected timesheets except the person’s own', async () => {
    time.approveTimesheet.mockResolvedValue(done)
    const sheet = LIST_ROWS['projects.timesheets']
    server.rows = [sheet, { ...sheet, id: 'tsh_own', userId: 'usr_me' }]
    showList('projects.timesheets')
    await userEvent.click(
      await screen.findByRole('checkbox', { name: /select all/i })
    )
    const bar = await screen.findByRole('toolbar', { name: 'Selected rows' })
    await userEvent.click(within(bar).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(time.approveTimesheet.mock.calls).toEqual([['tsh_1']])
  })
})

describe('notifications', () => {
  beforeEach(() => markRead.mockResolvedValue(done))

  it('marks every unread notification, page by page', async () => {
    showList('projects.notifications')
    await screen.findByRole('table')
    const row = LIST_ROWS['projects.notifications']
    const pages = [[row], [{ ...row, id: 'ntf_2' }], []]
    markRead.mockImplementation(async () => {
      server.rows = pages[1]!
      pages.shift()
      return done
    })
    await userEvent.click(
      screen.getByRole('button', { name: 'Mark all as read' })
    )
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(markRead.mock.calls).toEqual([['ntf_1'], ['ntf_2']])
  })

  it('stops when one can’t be marked', async () => {
    markRead.mockResolvedValue({ data: null, error: { message: 'Down.' } })
    showList('projects.notifications')
    await screen.findByRole('table')
    await userEvent.click(
      screen.getByRole('button', { name: 'Mark all as read' })
    )
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(markRead).toHaveBeenCalledTimes(1)
  })
})

describe('customers', () => {
  it('says that billing has to be set up, not that a request failed', async () => {
    server.error = {
      code: 'projects/customers-billing-not-configured',
      message: 'HTTP 503 upstream',
    }
    showList('projects.customers')
    expect(
      await screen.findByText(
        'The billing customer directory is not configured'
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/upstream/)).not.toBeInTheDocument()
  })

  it('offers an agreement only the next steps of its status', async () => {
    customers.moveAgreement.mockResolvedValue({ ok: true })
    const agreement = LIST_ROWS['projects.agreements']
    server.rows = [
      { ...agreement, status: 'draft' },
      { ...agreement, id: 'agr_2', status: 'expired' },
    ]
    showList('projects.agreements')
    await rowMenu()
    await userEvent.click(await screen.findByText('Send to internal review…'))
    expect(screen.queryByText(/Upload signed copy/)).not.toBeInTheDocument()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Send to internal review' })
    )
    expect(customers.moveAgreement).toHaveBeenCalledWith(
      'agr_1',
      'internal_review'
    )
  })

  it('asks for the conditions of a conditional approval', async () => {
    customers.recordDecision.mockResolvedValue({ ok: true })
    showList('projects.approvals')
    await rowMenu()
    await userEvent.click(await screen.findByText('Record decision…'))
    const dialog = await screen.findByRole('dialog')
    await userEvent.selectOptions(
      within(dialog).getByLabelText('Decision'),
      'conditional'
    )
    expect(within(dialog).getByLabelText('Conditions')).toBeRequired()
    await userEvent.type(
      within(dialog).getByLabelText('Conditions'),
      'After the audit'
    )
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Record' })
    )
    const [id, form] = customers.recordDecision.mock.calls[0]!
    expect(id).toBe('apr_1')
    expect((form as FormData).get('exceptions')).toBe('After the audit')
  })
})
