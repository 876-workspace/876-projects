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
  usePathname: () => '/m/tickets',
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

const { default: ModuleRecordsPage } = await import('./page.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = 'q=login&status=open&after=cur_1&cursor=cur_2'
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

describe('ModuleRecordsPage', () => {
  it('consolidates status filter into the single Filter menu and drops cursors on chip remove and change', async () => {
    render(
      await ModuleRecordsPage({
        params: Promise.resolve({ moduleKey: 'tickets' }),
        searchParams: Promise.resolve({
          q: 'login',
          status: 'open',
          after: 'cur_1',
          cursor: 'cur_2',
        }),
      })
    )

    expect(
      screen.getByRole('link', { name: 'Remove status filter' })
    ).toHaveAttribute('href', '/m/tickets?q=login')

    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'closed' },
    })
    expect(mocks.push).toHaveBeenCalledWith('/m/tickets?q=login&status=closed')
  })
})
