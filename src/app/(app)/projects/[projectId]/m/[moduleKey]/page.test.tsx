/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loadModuleBundle: vi.fn(),
  listRecords: vi.fn(),
  push: vi.fn(),
  search: '',
}))

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
  useRouter: () => ({ push: mocks.push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/projects/prj_1/m/tickets',
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: vi.fn().mockResolvedValue({ permissions: [] }),
  requireProjectsContext: vi.fn().mockResolvedValue({ orgId: 'org_1' }),
}))
vi.mock('@/lib/custom-modules/module-access', () => ({
  callerRoleKeys: () => [],
}))
vi.mock('@/lib/custom-modules/record-pages', () => ({
  loadModuleBundle: mocks.loadModuleBundle,
}))
vi.mock('@/lib/custom-modules/service-with-roles', () => ({
  serviceWithRoleKeys: () => ({
    customModules: { listRecords: mocks.listRecords },
  }),
}))
vi.mock('@/features/projects/components/record-list', () => ({
  ProjectsRecordList: () => <div data-testid="record-list" />,
}))

const { default: ProjectModuleRecordsPage } = await import('./page.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = 'q=login&status=open&before=cur_0&starting_after=cur_1'
  mocks.loadModuleBundle.mockResolvedValue({
    status: 'ok',
    bundle: {
      module: {
        id: 'mod_1',
        key: 'tickets',
        pluralName: 'Tickets',
        singularName: 'Ticket',
      },
      statuses: [
        { key: 'open', label: 'Open' },
        { key: 'closed', label: 'Closed' },
      ],
      fields: [],
    },
  })
  mocks.listRecords.mockResolvedValue({ data: { data: [] }, error: null })
})

afterEach(cleanup)

describe('ProjectModuleRecordsPage', () => {
  it('consolidates status filter into the single Filter menu and drops cursors on chip remove and change', async () => {
    render(
      await ProjectModuleRecordsPage({
        params: Promise.resolve({ projectId: 'prj_1', moduleKey: 'tickets' }),
        searchParams: Promise.resolve({
          q: 'login',
          status: 'open',
          before: 'cur_0',
          starting_after: 'cur_1',
        }),
      })
    )

    expect(
      screen.getByRole('link', { name: 'Remove status filter' })
    ).toHaveAttribute('href', '/projects/prj_1/m/tickets?q=login')

    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'closed' },
    })
    expect(mocks.push).toHaveBeenCalledWith(
      '/projects/prj_1/m/tickets?q=login&status=closed'
    )
  })
  it('keeps the selected Project when changing server order and paginating a board', async () => {
    const query = { view: 'board', sort: 'title', after: 'old', status: 'open' }
    mocks.search = new URLSearchParams(query).toString()
    mocks.listRecords.mockResolvedValueOnce({ error: null, data: {
      data: [{ id: 'next', title: 'A visible ticket', statusKey: 'open', fields: {}, updatedAt: 1700000000 }],
      has_more: true, total_count: 32,
    } })
    render(await ProjectModuleRecordsPage({
      params: Promise.resolve({ projectId: 'prj_1', moduleKey: 'tickets' }),
      searchParams: Promise.resolve(query),
    }))
    expect(mocks.listRecords).toHaveBeenCalledWith('org_1', 'mod_1', {
      projectId: 'prj_1', status: 'open', sort: 'title', startingAfter: 'old',
    })
    expect(screen.getByRole('link', { name: 'A visible ticket' })).toHaveAttribute('href', '/m/tickets/next')
    expect(screen.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href', '/projects/prj_1/m/tickets?view=board&sort=title&status=open&after=next'
    )
  })

})
