/** @vitest-environment jsdom */
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loadModuleBundle: vi.fn(),
  listRecords: vi.fn(),
  filterSelect: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/projects/prj_1/m/tickets',
  useSearchParams: () => new URLSearchParams(),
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
vi.mock('@/design-system/primitives/projects-filter-select', () => ({
  ProjectsFilterSelect: (props: Record<string, unknown>) => {
    mocks.filterSelect(props)
    return <select aria-label="Filter by status" />
  },
}))

const { default: ProjectModuleRecordsPage } = await import('./page.js')

beforeEach(() => {
  vi.clearAllMocks()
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
  it('builds status filter option hrefs from current query and drops cursors', async () => {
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

    expect(mocks.filterSelect).toHaveBeenCalledTimes(1)
    const { options } = mocks.filterSelect.mock.calls[0][0] as {
      options: Array<{ value: string; label: string; href: string }>
    }
    expect(options).toEqual([
      {
        value: '',
        label: 'All statuses',
        href: '/projects/prj_1/m/tickets?q=login',
      },
      {
        value: 'open',
        label: 'Open',
        href: '/projects/prj_1/m/tickets?q=login&status=open',
      },
      {
        value: 'closed',
        label: 'Closed',
        href: '/projects/prj_1/m/tickets?q=login&status=closed',
      },
    ])
  })
})
