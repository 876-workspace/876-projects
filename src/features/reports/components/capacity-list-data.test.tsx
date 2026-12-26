import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ list: vi.fn(), labels: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/settings',
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: { capacity: { list: mocks.list } },
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.labels,
}))

const { CapacityListData } = await import('./capacity-list-data.js')

const CAPACITY = {
  object: 'projects.member-capacity' as const,
  id: 'cap_1',
  tenantId: 'tnt_1',
  userId: 'usr_1',
  minutesPerWeek: 2400,
  effectiveFrom: 1788220800,
  effectiveTo: null,
  createdAt: 1788220800,
  updatedAt: 1788220800,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({
    data: { object: 'list', data: [CAPACITY] },
    error: null,
  })
  mocks.labels.mockResolvedValue({ labels: { usr_1: 'Ada' }, error: null })
})

describe('CapacityListData', () => {
  it('names the member each week of capacity belongs to', async () => {
    render(await CapacityListData({ orgId: 'org_1' }))

    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('40h')).toBeInTheDocument()
  })

  it('never shows the member id when the directory has no name', async () => {
    mocks.labels.mockResolvedValue({ labels: {}, error: null })

    render(await CapacityListData({ orgId: 'org_1' }))

    expect(screen.getByText('Former member')).toBeInTheDocument()
    expect(screen.queryByText('usr_1')).not.toBeInTheDocument()
  })

  it('banners a directory that could not be read and keeps the table', async () => {
    mocks.labels.mockResolvedValue({
      labels: {},
      error: {
        code: 'platform/unavailable',
        message: 'The directory could not be read.',
      },
    })

    render(await CapacityListData({ orgId: 'org_1' }))

    expect(
      screen.getByText('Some capacity data could not be loaded')
    ).toBeInTheDocument()
    expect(screen.getByText('40h')).toBeInTheDocument()
  })

  it('says capacity could not be read and never calls it empty', async () => {
    mocks.list.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/tenant-not-found',
        message: 'That organization does not exist.',
      },
    })

    render(await CapacityListData({ orgId: 'org_1' }))

    expect(
      screen.getByText('Some capacity data could not be loaded')
    ).toBeInTheDocument()
    expect(screen.queryByText('No capacity recorded')).not.toBeInTheDocument()
  })
})
